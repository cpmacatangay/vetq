import type { Db } from '../db.ts';
import { inTransaction } from '../db.ts';
import { AppError } from '../errors.ts';
import {
  estimateWaitRange,
  type WaitRange,
} from '../domain/wait-estimate.ts';
import { sortByQueueOrder } from '../domain/ordering.ts';
import { clinicDateString, nowIso } from '../time.ts';
import { writeAudit } from './audit.ts';
import type { SessionUser } from './auth.ts';
import { bumpRevision } from './revision.ts';
import type { RevisionHub } from './revision-hub.ts';
import { getBooleanSetting } from './settings.ts';

export type TicketStatus =
  | 'waiting'
  | 'called'
  | 'in_service'
  | 'completed'
  | 'skipped'
  | 'no_show'
  | 'cancelled'
  | 'on_hold';

export type TicketType = 'walk_in' | 'appointment';
export type TicketPriority = 'standard' | 'urgent';

export interface TicketRow {
  id: number;
  day: string;
  number: number;
  code: string;
  type: TicketType;
  priority: TicketPriority;
  urgent_reason: string | null;
  visit_reason: string;
  pet_name: string;
  owner_name: string;
  status: TicketStatus;
  room_id: number | null;
  appointment_id: number | null;
  arrival_seq: number;
  created_at: string;
  called_at: string | null;
  service_started_at: string | null;
  completed_at: string | null;
  recall_count: number;
  archived_at: string | null;
  updated_at: string;
}

export interface KioskTicketCreated {
  number: string;
  day: string;
  petName: string;
  position: number;
  estimatedWait: WaitRange;
}

export interface KioskTicketStatus {
  number: string;
  status: TicketStatus;
  position: number | null;
  estimatedWait: WaitRange | null;
  roomName: string | null;
}

export function getTicketById(db: Db, id: number): TicketRow | null {
  const row = db.prepare('SELECT * FROM tickets WHERE id = ?').get(id) as TicketRow | undefined;
  return row ?? null;
}

export function allocateDailyNumber(db: Db, day: string): number {
  const counter = db
    .prepare('SELECT last_number FROM ticket_counter WHERE day = ?')
    .get(day) as { last_number: number } | undefined;
  if (!counter) {
    db.prepare('INSERT INTO ticket_counter (day, last_number) VALUES (?, 1)').run(day);
    return 1;
  }
  const number = counter.last_number + 1;
  db.prepare('UPDATE ticket_counter SET last_number = ? WHERE day = ?').run(number, day);
  return number;
}

export function allocateTicketCode(db: Db, day: string, prefix: string): string {
  const counter = db
    .prepare('SELECT last_number FROM ticket_prefix_counter WHERE day = ? AND prefix = ?')
    .get(day, prefix) as { last_number: number } | undefined;
  let sequence = 1;
  if (!counter) {
    db.prepare(
      'INSERT INTO ticket_prefix_counter (day, prefix, last_number) VALUES (?, ?, 1)',
    ).run(day, prefix);
  } else {
    sequence = counter.last_number + 1;
    db.prepare(
      'UPDATE ticket_prefix_counter SET last_number = ? WHERE day = ? AND prefix = ?',
    ).run(sequence, day, prefix);
  }
  return `${prefix}${String(sequence).padStart(2, '0')}`;
}

export function nextArrivalSeq(db: Db): number {
  const row = db
    .prepare('SELECT COALESCE(MAX(arrival_seq), 0) + 1 AS next FROM tickets')
    .get() as { next: number };
  return row.next;
}

export function appointmentsBeforeWalkins(db: Db): boolean {
  return getBooleanSetting(db, 'appointments_before_walkins', true);
}

export function listWaitingOrdered(db: Db, policy: boolean, day: string): TicketRow[] {
  const rows = db
    .prepare("SELECT * FROM tickets WHERE status = 'waiting' AND archived_at IS NULL AND day = ?")
    .all(day) as unknown as TicketRow[];
  return sortByQueueOrder(rows, policy);
}

export function positionOfWaitingTicket(
  db: Db,
  ticketId: number,
  policy: boolean,
  day: string,
): number {
  const waiting = listWaitingOrdered(db, policy, day);
  const index = waiting.findIndex((t) => t.id === ticketId);
  return index >= 0 ? index + 1 : 1;
}

export function recentServiceMinutes(db: Db, limit = 20): number[] {
  const rows = db
    .prepare(
      `SELECT service_started_at, completed_at FROM tickets
       WHERE status = 'completed' AND service_started_at IS NOT NULL AND completed_at IS NOT NULL
       ORDER BY completed_at DESC LIMIT ?`,
    )
    .all(limit) as Array<{ service_started_at: string; completed_at: string }>;
  return rows
    .map((r) => (new Date(r.completed_at).getTime() - new Date(r.service_started_at).getTime()) / 60000)
    .filter((m) => Number.isFinite(m) && m >= 0);
}

export function countActiveRooms(db: Db): number {
  const row = db.prepare('SELECT COUNT(*) AS n FROM rooms WHERE active = 1').get() as { n: number };
  return row.n;
}

export function waitEstimateForPosition(db: Db, position: number): WaitRange {
  return estimateWaitRange(position, countActiveRooms(db), recentServiceMinutes(db));
}

export function listActiveVisitReasons(db: Db): Array<{ id: number; name: string }> {
  return db
    .prepare('SELECT id, name FROM visit_reasons WHERE active = 1 ORDER BY sort_order, id')
    .all() as Array<{ id: number; name: string }>;
}

export interface InsertWalkInParams {
  visitReasonId: number;
  petName: string;
  ownerName: string;
  actorUserId: number | null;
  timestamp: string;
  day: string;
  source: 'kiosk' | 'staff';
}

export function insertWalkInTicket(db: Db, params: InsertWalkInParams): TicketRow {
  const reason = db
    .prepare('SELECT id, name, prefix FROM visit_reasons WHERE id = ? AND active = 1')
    .get(params.visitReasonId) as { id: number; name: string; prefix: string } | undefined;
  if (!reason) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid input', [
      { field: 'visitReasonId', message: 'unknown or inactive visit reason' },
    ]);
  }

  const number = allocateDailyNumber(db, params.day);
  const code = allocateTicketCode(db, params.day, reason.prefix);
  const arrivalSeq = nextArrivalSeq(db);

  const insert = db
    .prepare(
      `INSERT INTO tickets
         (day, number, code, type, priority, visit_reason, pet_name, owner_name, status, arrival_seq, created_at, updated_at)
       VALUES (?, ?, ?, 'walk_in', 'standard', ?, ?, ?, 'waiting', ?, ?, ?)`,
    )
    .run(
      params.day,
      number,
      code,
      reason.name,
      params.petName,
      params.ownerName,
      arrivalSeq,
      params.timestamp,
      params.timestamp,
    );
  const ticketId = Number(insert.lastInsertRowid);

  db.prepare(
    `INSERT INTO ticket_events (ticket_id, action, from_status, to_status, actor_user_id, note, created_at)
     VALUES (?, 'created', NULL, 'waiting', ?, NULL, ?)`,
  ).run(ticketId, params.actorUserId, params.timestamp);
  writeAudit(db, {
    actorUserId: params.actorUserId,
    action: 'ticket_created',
    entityType: 'ticket',
    entityId: ticketId,
    details: { number: code, day: params.day, source: params.source },
    createdAt: params.timestamp,
  });

  const row = getTicketById(db, ticketId);
  if (!row) throw new AppError(500, 'INTERNAL_ERROR', 'Ticket could not be loaded');
  return row;
}

export interface CreateKioskTicketInput {
  requestId: string;
  visitReasonId: number;
  petName: string;
  ownerName: string;
}

export function createKioskTicket(
  db: Db,
  hub: RevisionHub,
  input: CreateKioskTicketInput,
  opts: { now?: Date; clinicTz?: string } = {},
): { created: boolean; ticket: KioskTicketCreated } {
  const now = opts.now ?? new Date();
  const clinicTz = opts.clinicTz ?? 'UTC';
  const timestamp = now.toISOString();
  const day = clinicDateString(now, clinicTz);

  let created = false;
  let ticketId = 0;
  let revision = 0;

  inTransaction(db, () => {
    const existing = db
      .prepare(
        `SELECT t.id FROM kiosk_requests k JOIN tickets t ON t.id = k.ticket_id
         WHERE k.request_id = ?`,
      )
      .get(input.requestId) as { id: number } | undefined;
    if (existing) {
      ticketId = existing.id;
      return;
    }

    const row = insertWalkInTicket(db, {
      visitReasonId: input.visitReasonId,
      petName: input.petName,
      ownerName: input.ownerName,
      actorUserId: null,
      timestamp,
      day,
      source: 'kiosk',
    });
    ticketId = row.id;
    db.prepare('INSERT INTO kiosk_requests (request_id, ticket_id, created_at) VALUES (?, ?, ?)').run(
      input.requestId,
      ticketId,
      timestamp,
    );
    revision = bumpRevision(db);
    created = true;
  });

  if (created) hub.broadcast(revision);

  const row = getTicketById(db, ticketId);
  if (!row) throw new AppError(500, 'INTERNAL_ERROR', 'Ticket could not be loaded');
  const position = row.status === 'waiting' ? positionOfWaitingTicket(db, row.id, appointmentsBeforeWalkins(db), day) : 1;
  const ticket: KioskTicketCreated = {
    number: row.code,
    day: row.day,
    petName: row.pet_name,
    position,
    estimatedWait:
      row.status === 'waiting' ? waitEstimateForPosition(db, position) : { minMinutes: 0, maxMinutes: 0 },
  };
  return { created, ticket };
}

export function getKioskTicketStatus(
  db: Db,
  ticketNumber: string,
  opts: { now?: Date; clinicTz?: string } = {},
): KioskTicketStatus {
  const now = opts.now ?? new Date();
  const clinicTz = opts.clinicTz ?? 'UTC';
  const day = clinicDateString(now, clinicTz);
  const code = ticketNumber.trim().toUpperCase();
  const row = db
    .prepare(
      `SELECT t.*, r.name AS room_name
       FROM tickets t LEFT JOIN rooms r ON r.id = t.room_id
       WHERE t.day = ? AND t.code = ?`,
    )
    .get(day, code) as (TicketRow & { room_name: string | null }) | undefined;
  if (!row) {
    throw new AppError(404, 'TICKET_NOT_FOUND', 'Ticket not found');
  }

  let position: number | null = null;
  let estimatedWait: WaitRange | null = null;
  let roomName: string | null = null;
  if (row.status === 'waiting' && row.archived_at === null) {
    position = positionOfWaitingTicket(db, row.id, appointmentsBeforeWalkins(db), day);
    estimatedWait = waitEstimateForPosition(db, position);
  } else if (row.status === 'called' || row.status === 'in_service') {
    roomName = row.room_name;
  }
  return {
    number: row.code,
    status: row.status,
    position,
    estimatedWait,
    roomName,
  };
}

export function setTicketPriority(
  db: Db,
  hub: RevisionHub,
  ticketId: number,
  input: { priority: 'urgent' | 'standard'; reason?: string },
  actor: SessionUser,
  opts: { now?: Date } = {},
): TicketRow {
  const timestamp = nowIso(opts.now ?? new Date());
  let revision = 0;
  inTransaction(db, () => {
    const row = getTicketById(db, ticketId);
    if (!row) throw new AppError(404, 'NOT_FOUND', 'Ticket not found');
    if (row.status !== 'waiting') {
      throw new AppError(
        409,
        'INVALID_TRANSITION',
        `Cannot change priority of a ticket that is ${row.status}`,
      );
    }
    const reason = input.priority === 'urgent' ? (input.reason ?? '') : null;
    db.prepare(
      'UPDATE tickets SET priority = ?, urgent_reason = ?, updated_at = ? WHERE id = ?',
    ).run(input.priority, reason, timestamp, ticketId);
    db.prepare(
      `INSERT INTO ticket_events (ticket_id, action, from_status, to_status, room_id, actor_user_id, note, created_at)
       VALUES (?, 'priority_changed', ?, ?, NULL, ?, ?, ?)`,
    ).run(ticketId, row.status, row.status, actor.id, reason, timestamp);
    writeAudit(db, {
      actorUserId: actor.id,
      action: 'ticket_priority_changed',
      entityType: 'ticket',
      entityId: ticketId,
      details: { number: row.code, priority: input.priority, reason },
      createdAt: timestamp,
    });
    revision = bumpRevision(db);
  });
  hub.broadcast(revision);
  const updated = getTicketById(db, ticketId);
  if (!updated) throw new AppError(500, 'INTERNAL_ERROR', 'Ticket could not be loaded');
  return updated;
}
