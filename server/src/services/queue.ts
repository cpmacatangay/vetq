import type { Db } from '../db.ts';
import { inTransaction } from '../db.ts';
import {
  eventActionFor,
  getTargetStatus,
  type LifecycleAction,
} from '../domain/lifecycle.ts';
import { sortByQueueOrder } from '../domain/ordering.ts';
import { AppError } from '../errors.ts';
import { clinicDateString, nowIso } from '../time.ts';
import { writeAudit } from './audit.ts';
import type { SessionUser } from './auth.ts';
import { bumpRevision, getRevision } from './revision.ts';
import type { RevisionHub } from './revision-hub.ts';
import {
  appointmentsBeforeWalkins,
  getTicketById,
  insertWalkInTicket,
  listWaitingOrdered,
  type TicketPriority,
  type TicketRow,
  type TicketStatus,
  type TicketType,
} from './tickets.ts';

export const TICKET_STATUSES: readonly TicketStatus[] = [
  'waiting',
  'called',
  'in_service',
  'completed',
  'skipped',
  'no_show',
  'cancelled',
  'on_hold',
];

export interface TicketSummary {
  id: number;
  day: string;
  number: string;
  type: TicketType;
  priority: TicketPriority;
  urgentReason: string | null;
  visitReason: string;
  petName: string;
  ownerName: string;
  status: TicketStatus;
  roomId: number | null;
  roomName: string | null;
  appointmentCode: string | null;
  recallCount: number;
  createdAt: string;
  calledAt: string | null;
  waitMinutes: number | null;
}

interface TicketJoinedRow extends TicketRow {
  room_name: string | null;
  appointment_code: string | null;
}

const SUMMARY_SELECT = `SELECT t.*, r.name AS room_name, a.code AS appointment_code
  FROM tickets t
  LEFT JOIN rooms r ON r.id = t.room_id
  LEFT JOIN appointments a ON a.id = t.appointment_id`;

function toSummary(row: TicketJoinedRow, now: Date): TicketSummary {
  const waitMinutes =
    row.status === 'waiting' || row.status === 'on_hold'
      ? Math.max(0, Math.floor((now.getTime() - new Date(row.created_at).getTime()) / 60000))
      : row.called_at
        ? Math.max(
            0,
            Math.floor(
              (new Date(row.called_at).getTime() - new Date(row.created_at).getTime()) / 60000,
            ),
          )
        : null;
  return {
    id: row.id,
    day: row.day,
    number: row.code,
    type: row.type,
    priority: row.priority,
    urgentReason: row.urgent_reason,
    visitReason: row.visit_reason,
    petName: row.pet_name,
    ownerName: row.owner_name,
    status: row.status,
    roomId: row.room_id,
    roomName: row.room_name,
    appointmentCode: row.appointment_code,
    recallCount: row.recall_count,
    createdAt: row.created_at,
    calledAt: row.called_at,
    waitMinutes,
  };
}

export function getSummaryById(db: Db, id: number, now: Date = new Date()): TicketSummary {
  const row = db.prepare(`${SUMMARY_SELECT} WHERE t.id = ?`).get(id) as
    | TicketJoinedRow
    | undefined;
  if (!row) throw new AppError(404, 'NOT_FOUND', 'Ticket not found');
  return toSummary(row, now);
}

export interface RoomActiveTicket {
  id: number;
  number: string;
  petName: string;
  status: TicketStatus;
  ownerName?: string;
  visitReason?: string;
  type?: TicketType;
  priority?: TicketPriority;
  waitMinutes?: number | null;
}

export interface RoomSnapshot {
  id: number;
  name: string;
  active: boolean;
  activeTickets: RoomActiveTicket[];
}

export interface QueueSnapshot {
  revision: number;
  waiting: TicketSummary[];
  onHold: TicketSummary[];
  inService: TicketSummary[];
  rooms: RoomSnapshot[];
  waitingCount: number;
}

export function getQueueSnapshot(
  db: Db,
  opts: { now?: Date; clinicTz?: string } = {},
): QueueSnapshot {
  const now = opts.now ?? new Date();
  const day = clinicDateString(now, opts.clinicTz ?? 'UTC');
  const policy = appointmentsBeforeWalkins(db);
  const waitingRows = db
    .prepare(
      `${SUMMARY_SELECT} WHERE t.status = 'waiting' AND t.archived_at IS NULL AND t.day = ?`,
    )
    .all(day) as unknown as TicketJoinedRow[];
  const waiting = sortByQueueOrder(waitingRows, policy).map((row) => toSummary(row, now));

  const onHold = (
    db
      .prepare(
        `${SUMMARY_SELECT} WHERE t.status = 'on_hold' AND t.archived_at IS NULL AND t.day = ? ORDER BY t.arrival_seq ASC`,
      )
      .all(day) as unknown as TicketJoinedRow[]
  ).map((row) => toSummary(row, now));

  const inService = (
    db
      .prepare(
        `${SUMMARY_SELECT} WHERE t.status = 'in_service' AND t.archived_at IS NULL AND t.day = ? ORDER BY COALESCE(t.called_at, t.created_at) ASC, t.id ASC`,
      )
      .all(day) as unknown as TicketJoinedRow[]
  ).map((row) => toSummary(row, now));

  const roomRows = db
    .prepare('SELECT id, name, active FROM rooms ORDER BY sort_order ASC, id ASC')
    .all() as Array<{ id: number; name: string; active: number }>;
  const activeStmt = db.prepare(
    `SELECT id, code, pet_name, status, owner_name, visit_reason, type, priority, created_at, called_at FROM tickets
     WHERE room_id = ? AND status IN ('called', 'in_service') AND archived_at IS NULL AND day = ?
     ORDER BY COALESCE(called_at, created_at) ASC, id ASC`,
  );
  const rooms: RoomSnapshot[] = roomRows.map((room) => ({
    id: room.id,
    name: room.name,
    active: room.active === 1,
    activeTickets: (
      activeStmt.all(room.id, day) as Array<{
        id: number;
        code: string;
        pet_name: string;
        status: TicketStatus;
        owner_name: string;
        visit_reason: string;
        type: TicketType;
        priority: TicketPriority;
        created_at: string;
        called_at: string | null;
      }>
    ).map((t) => ({
      id: t.id,
      number: t.code,
      petName: t.pet_name,
      status: t.status,
      ownerName: t.owner_name,
      visitReason: t.visit_reason,
      type: t.type,
      priority: t.priority,
      waitMinutes: Math.max(
        0,
        Math.floor(
          ((t.called_at ? new Date(t.called_at).getTime() : now.getTime()) -
            new Date(t.created_at).getTime()) /
            60000,
        ),
      ),
    })),
  }));

  return {
    revision: getRevision(db),
    waiting,
    onHold,
    inService,
    rooms,
    waitingCount: waiting.length,
  };
}

export interface TicketFilters {
  day?: string | null;
  status?: TicketStatus | null;
  q?: string | null;
}

export function listTickets(
  db: Db,
  filters: TicketFilters,
  opts: { now?: Date; clinicTz?: string } = {},
): TicketSummary[] {
  const now = opts.now ?? new Date();
  const day = filters.day ?? clinicDateString(now, opts.clinicTz ?? 'UTC');
  let sql = `${SUMMARY_SELECT} WHERE t.day = ?`;
  const params: Array<string | number> = [day];
  if (filters.status) {
    sql += ' AND t.status = ?';
    params.push(filters.status);
  }
  if (filters.q) {
    const escaped = filters.q.replace(/[\\%_]/g, '\\$&');
    const like = `%${escaped}%`;
    sql +=
      " AND (t.pet_name LIKE ? ESCAPE '\\' OR t.owner_name LIKE ? ESCAPE '\\' OR UPPER(t.code) = UPPER(?))";
    params.push(like, like, filters.q);
  }
  sql += ' ORDER BY t.arrival_seq ASC';
  const rows = db.prepare(sql).all(...params) as unknown as TicketJoinedRow[];
  return rows.map((row) => toSummary(row, now));
}

export interface TicketEventView {
  id: number;
  action: string;
  fromStatus: string | null;
  toStatus: string;
  roomName: string | null;
  actorName: string | null;
  note: string | null;
  createdAt: string;
}

export function getTicketDetail(
  db: Db,
  ticketId: number,
  now: Date = new Date(),
): { ticket: TicketSummary; events: TicketEventView[] } {
  const ticket = getSummaryById(db, ticketId, now);
  const rows = db
    .prepare(
      `SELECT e.id, e.action, e.from_status, e.to_status, r.name AS room_name,
              u.display_name AS actor_name, e.note, e.created_at
       FROM ticket_events e
       LEFT JOIN rooms r ON r.id = e.room_id
       LEFT JOIN users u ON u.id = e.actor_user_id
       WHERE e.ticket_id = ?
       ORDER BY e.id ASC`,
    )
    .all(ticketId) as Array<{
    id: number;
    action: string;
    from_status: string | null;
    to_status: string;
    room_name: string | null;
    actor_name: string | null;
    note: string | null;
    created_at: string;
  }>;
  return {
    ticket,
    events: rows.map((row) => ({
      id: row.id,
      action: row.action,
      fromStatus: row.from_status,
      toStatus: row.to_status,
      roomName: row.room_name,
      actorName: row.actor_name,
      note: row.note,
      createdAt: row.created_at,
    })),
  };
}

export function createStaffWalkInTicket(
  db: Db,
  hub: RevisionHub,
  input: { visitReasonId: number; petName: string; ownerName: string },
  actor: SessionUser,
  opts: { now?: Date; clinicTz?: string } = {},
): TicketSummary {
  const now = opts.now ?? new Date();
  const day = clinicDateString(now, opts.clinicTz ?? 'UTC');
  const timestamp = nowIso(now);
  let ticketId = 0;
  let revision = 0;
  inTransaction(db, () => {
    const row = insertWalkInTicket(db, {
      visitReasonId: input.visitReasonId,
      petName: input.petName,
      ownerName: input.ownerName,
      actorUserId: actor.id,
      timestamp,
      day,
      source: 'staff',
    });
    ticketId = row.id;
    revision = bumpRevision(db);
  });
  hub.broadcast(revision);
  return getSummaryById(db, ticketId, now);
}

export function callNext(
  db: Db,
  hub: RevisionHub,
  input: { roomId: number; confirmOccupied?: boolean },
  actor: SessionUser,
  opts: { now?: Date; clinicTz?: string } = {},
): TicketSummary {
  const now = opts.now ?? new Date();
  const clinicDay = clinicDateString(now, opts.clinicTz ?? 'UTC');
  const timestamp = nowIso(now);
  let ticketId = 0;
  let revision = 0;

  inTransaction(db, () => {
    const room = db
      .prepare('SELECT id, name FROM rooms WHERE id = ? AND active = 1')
      .get(input.roomId) as { id: number; name: string } | undefined;
    if (!room) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid input', [
        { field: 'roomId', message: 'unknown or inactive room' },
      ]);
    }
    const waiting = listWaitingOrdered(db, appointmentsBeforeWalkins(db), clinicDay);
    if (waiting.length === 0) {
      throw new AppError(404, 'NO_WAITING_TICKETS', 'No one is waiting');
    }
    const next = waiting[0]!;
    getTargetStatus('call', next.status, actor.role);

    const occupied = db
      .prepare(
        `SELECT id, code, pet_name, status FROM tickets
         WHERE room_id = ? AND status IN ('called', 'in_service') AND archived_at IS NULL AND day = ?
         ORDER BY COALESCE(called_at, created_at) ASC, id ASC`,
      )
      .all(room.id, clinicDay) as Array<{ id: number; code: string; pet_name: string; status: TicketStatus }>;

    if (occupied.length > 0 && input.confirmOccupied !== true) {
      throw new AppError(409, 'ROOM_OCCUPIED', `Room ${room.name} already has tickets`, {
        room: { id: room.id, name: room.name },
        activeTickets: occupied.map((t) => ({
          id: t.id,
          number: t.code,
          petName: t.pet_name,
          status: t.status,
        })),
      });
    }
    const confirmed = occupied.length > 0 && input.confirmOccupied === true;

    db.prepare(
      "UPDATE tickets SET status = 'called', room_id = ?, called_at = ?, updated_at = ? WHERE id = ?",
    ).run(room.id, timestamp, timestamp, next.id);
    db.prepare(
      `INSERT INTO ticket_events (ticket_id, action, from_status, to_status, room_id, actor_user_id, note, created_at)
       VALUES (?, 'called', ?, 'called', ?, ?, ?, ?)`,
    ).run(
      next.id,
      next.status,
      room.id,
      actor.id,
      confirmed ? 'confirmed occupied room' : null,
      timestamp,
    );
    writeAudit(db, {
      actorUserId: actor.id,
      action: 'ticket_called',
      entityType: 'ticket',
      entityId: next.id,
      details: { number: next.code, roomId: room.id, confirmOccupied: confirmed },
      createdAt: timestamp,
    });
    ticketId = next.id;
    revision = bumpRevision(db);
  });

  hub.broadcast(revision);
  return getSummaryById(db, ticketId, now);
}

export function performTicketAction(
  db: Db,
  hub: RevisionHub,
  ticketId: number,
  action: Exclude<LifecycleAction, 'call'>,
  actor: SessionUser,
  opts: { note?: string; now?: Date } = {},
): TicketSummary {
  const now = opts.now ?? new Date();
  const timestamp = nowIso(now);
  let revision = 0;

  inTransaction(db, () => {
    const row = getTicketById(db, ticketId);
    if (!row) throw new AppError(404, 'NOT_FOUND', 'Ticket not found');
    const to = getTargetStatus(action, row.status, actor.role);

    const fields: Record<string, string | number | null> = { status: to, updated_at: timestamp };
    let eventRoomId: number | null = row.room_id;
    if (action === 'recall') {
      fields.called_at = timestamp;
      fields.recall_count = row.recall_count + 1;
    } else if (action === 'start') {
      fields.service_started_at = timestamp;
    } else if (action === 'complete') {
      fields.completed_at = timestamp;
    } else if (action === 'skip' || action === 'no_show' || action === 'hold' || action === 'cancel') {
      fields.room_id = null;
      eventRoomId = null;
    }

    const assignments = Object.keys(fields)
      .map((column) => `${column} = ?`)
      .join(', ');
    const params: Array<string | number | null> = [...Object.values(fields), ticketId];
    db.prepare(`UPDATE tickets SET ${assignments} WHERE id = ?`).run(...params);

    const note = action === 'skip' && opts.note ? opts.note : null;
    const eventAction = eventActionFor(action);
    db.prepare(
      `INSERT INTO ticket_events (ticket_id, action, from_status, to_status, room_id, actor_user_id, note, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(ticketId, eventAction, row.status, to, eventRoomId, actor.id, note, timestamp);
    writeAudit(db, {
      actorUserId: actor.id,
      action: `ticket_${eventAction}`,
      entityType: 'ticket',
      entityId: ticketId,
      details: { number: row.code, from: row.status, to, ...(note ? { note } : {}) },
      createdAt: timestamp,
    });
    revision = bumpRevision(db);
  });

  hub.broadcast(revision);
  return getSummaryById(db, ticketId, now);
}

export function transferTicket(
  db: Db,
  hub: RevisionHub,
  ticketId: number,
  input: { roomId: number; confirmOccupied?: boolean },
  actor: SessionUser,
  opts: { now?: Date; clinicTz?: string } = {},
): TicketSummary {
  const now = opts.now ?? new Date();
  const clinicDay = clinicDateString(now, opts.clinicTz ?? 'UTC');
  const timestamp = nowIso(now);
  let revision = 0;

  inTransaction(db, () => {
    const row = getTicketById(db, ticketId);
    if (!row) throw new AppError(404, 'NOT_FOUND', 'Ticket not found');
    if (row.status !== 'called' && row.status !== 'in_service') {
      throw new AppError(409, 'INVALID_TRANSITION', `Cannot transfer a ticket that is ${row.status}`);
    }
    if (row.status === 'in_service' && actor.role === 'receptionist') {
      throw new AppError(403, 'FORBIDDEN', 'You do not have permission for this action');
    }
    const room = db
      .prepare('SELECT id, name FROM rooms WHERE id = ? AND active = 1')
      .get(input.roomId) as { id: number; name: string } | undefined;
    if (!room) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid input', [
        { field: 'roomId', message: 'unknown or inactive room' },
      ]);
    }
    if (room.id === row.room_id) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid input', [
        { field: 'roomId', message: 'ticket is already assigned to this room' },
      ]);
    }

    const occupied = db
      .prepare(
        `SELECT id, code, pet_name, status FROM tickets
         WHERE room_id = ? AND status IN ('called', 'in_service') AND archived_at IS NULL AND id != ? AND day = ?
         ORDER BY COALESCE(called_at, created_at) ASC, id ASC`,
      )
      .all(room.id, ticketId, clinicDay) as Array<{
      id: number;
      code: string;
      pet_name: string;
      status: TicketStatus;
    }>;
    if (occupied.length > 0 && input.confirmOccupied !== true) {
      throw new AppError(409, 'ROOM_OCCUPIED', `Room ${room.name} already has tickets`, {
        room: { id: room.id, name: room.name },
        activeTickets: occupied.map((t) => ({
          id: t.id,
          number: t.code,
          petName: t.pet_name,
          status: t.status,
        })),
      });
    }
    const confirmed = occupied.length > 0 && input.confirmOccupied === true;

    db.prepare('UPDATE tickets SET room_id = ?, updated_at = ? WHERE id = ?').run(
      room.id,
      timestamp,
      ticketId,
    );
    db.prepare(
      `INSERT INTO ticket_events (ticket_id, action, from_status, to_status, room_id, actor_user_id, note, created_at)
       VALUES (?, 'transferred', ?, ?, ?, ?, ?, ?)`,
    ).run(
      ticketId,
      row.status,
      row.status,
      room.id,
      actor.id,
      confirmed ? 'confirmed occupied room' : null,
      timestamp,
    );
    writeAudit(db, {
      actorUserId: actor.id,
      action: 'ticket_transferred',
      entityType: 'ticket',
      entityId: ticketId,
      details: {
        number: row.code,
        fromRoomId: row.room_id,
        toRoomId: room.id,
        confirmOccupied: confirmed,
      },
      createdAt: timestamp,
    });
    revision = bumpRevision(db);
  });

  hub.broadcast(revision);
  return getSummaryById(db, ticketId, now);
}
