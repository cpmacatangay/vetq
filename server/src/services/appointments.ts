import { randomBytes } from 'node:crypto';
import type { Db } from '../db.ts';
import { inTransaction } from '../db.ts';
import { AppError } from '../errors.ts';
import { clinicDateString, nowIso } from '../time.ts';
import type { WaitRange } from '../domain/wait-estimate.ts';
import { writeAudit } from './audit.ts';
import type { SessionUser } from './auth.ts';
import { bumpRevision } from './revision.ts';
import type { RevisionHub } from './revision-hub.ts';
import {
  allocateDailyNumber,
  allocateTicketCode,
  appointmentsBeforeWalkins,
  getTicketById,
  nextArrivalSeq,
  positionOfWaitingTicket,
  waitEstimateForPosition,
} from './tickets.ts';

export type AppointmentStatus = 'booked' | 'checked_in' | 'no_show' | 'cancelled';

export interface AppointmentView {
  id: number;
  code: string;
  scheduledAt: string;
  phone: string | null;
  petName: string;
  ownerName: string;
  visitReason: string;
  status: AppointmentStatus;
  ticketId: number | null;
}

interface AppointmentRow {
  id: number;
  code: string;
  scheduled_at: string;
  phone: string | null;
  pet_name: string;
  owner_name: string;
  visit_reason_id: number;
  status: AppointmentStatus;
  ticket_id: number | null;
  created_at: string;
  visit_reason_name: string;
  visit_reason_prefix: string;
}

const APPOINTMENT_SELECT = `SELECT a.*, vr.name AS visit_reason_name, vr.prefix AS visit_reason_prefix
  FROM appointments a JOIN visit_reasons vr ON vr.id = a.visit_reason_id`;

function toView(row: AppointmentRow): AppointmentView {
  return {
    id: row.id,
    code: row.code,
    scheduledAt: row.scheduled_at,
    phone: row.phone,
    petName: row.pet_name,
    ownerName: row.owner_name,
    visitReason: row.visit_reason_name,
    status: row.status,
    ticketId: row.ticket_id,
  };
}

function getAppointmentView(db: Db, id: number): AppointmentView {
  const row = db.prepare(`${APPOINTMENT_SELECT} WHERE a.id = ?`).get(id) as
    | AppointmentRow
    | undefined;
  if (!row) throw new AppError(404, 'NOT_FOUND', 'Appointment not found');
  return toView(row);
}

export function listAppointments(
  db: Db,
  filters: { from?: string | null; to?: string | null },
  opts: { clinicTz?: string } = {},
): AppointmentView[] {
  const clinicTz = opts.clinicTz ?? 'UTC';
  const rows = db
    .prepare(`${APPOINTMENT_SELECT} ORDER BY a.scheduled_at ASC, a.id ASC`)
    .all() as unknown as AppointmentRow[];
  return rows
    .map(toView)
    .filter((appointment) => {
      const localDay = clinicDateString(new Date(appointment.scheduledAt), clinicTz);
      if (filters.from && localDay < filters.from) return false;
      if (filters.to && localDay > filters.to) return false;
      return true;
    });
}

const CODE_SUFFIX_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateAppointmentCode(db: Db, reasonName: string): string {
  const prefix = reasonName.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3) || 'APT';
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const bytes = randomBytes(4);
    const suffix = [...bytes]
      .map((byte) => CODE_SUFFIX_CHARS[byte % CODE_SUFFIX_CHARS.length])
      .join('');
    const code = `${prefix}${suffix}`;
    const exists = db.prepare('SELECT 1 FROM appointments WHERE code = ?').get(code);
    if (!exists) return code;
  }
  throw new AppError(500, 'INTERNAL_ERROR', 'Could not generate a unique appointment code');
}

export interface CreateAppointmentInput {
  code: string | null;
  scheduledAt: string;
  phone: string | null;
  petName: string;
  ownerName: string;
  visitReasonId: number;
}

export function createAppointment(
  db: Db,
  hub: RevisionHub,
  input: CreateAppointmentInput,
  actor: SessionUser,
  opts: { now?: Date } = {},
): AppointmentView {
  const timestamp = nowIso(opts.now ?? new Date());
  let appointmentId = 0;
  let revision = 0;
  inTransaction(db, () => {
    const reason = db
      .prepare('SELECT id, name FROM visit_reasons WHERE id = ? AND active = 1')
      .get(input.visitReasonId) as { id: number; name: string } | undefined;
    if (!reason) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid input', [
        { field: 'visitReasonId', message: 'unknown or inactive visit reason' },
      ]);
    }
    const code = input.code ?? generateAppointmentCode(db, reason.name);
    try {
      const result = db
        .prepare(
          `INSERT INTO appointments
             (code, scheduled_at, phone, pet_name, owner_name, visit_reason_id, status, ticket_id, created_at)
           VALUES (?, ?, ?, ?, ?, ?, 'booked', NULL, ?)`,
        )
        .run(
          code,
          input.scheduledAt,
          input.phone,
          input.petName,
          input.ownerName,
          input.visitReasonId,
          timestamp,
        );
      appointmentId = Number(result.lastInsertRowid);
    } catch (err) {
      const message = err instanceof Error ? err.message : '';
      if (message.includes('UNIQUE') && message.includes('appointments.code')) {
        throw new AppError(409, 'DUPLICATE_CODE', 'Appointment code already exists');
      }
      throw err;
    }
    writeAudit(db, {
      actorUserId: actor.id,
      action: 'appointment_created',
      entityType: 'appointment',
      entityId: appointmentId,
      details: { code, scheduledAt: input.scheduledAt },
      createdAt: timestamp,
    });
    revision = bumpRevision(db);
  });
  hub.broadcast(revision);
  return getAppointmentView(db, appointmentId);
}

export function updateAppointmentStatus(
  db: Db,
  hub: RevisionHub,
  id: number,
  status: 'no_show' | 'cancelled',
  actor: SessionUser,
  opts: { now?: Date } = {},
): AppointmentView {
  const timestamp = nowIso(opts.now ?? new Date());
  let revision = 0;
  inTransaction(db, () => {
    const row = db.prepare('SELECT id, status FROM appointments WHERE id = ?').get(id) as
      | { id: number; status: AppointmentStatus }
      | undefined;
    if (!row) throw new AppError(404, 'NOT_FOUND', 'Appointment not found');
    if (row.status !== 'booked') {
      throw new AppError(409, 'INVALID_TRANSITION', `Cannot update an appointment that is ${row.status}`);
    }
    db.prepare('UPDATE appointments SET status = ? WHERE id = ?').run(status, id);
    writeAudit(db, {
      actorUserId: actor.id,
      action: 'appointment_status_changed',
      entityType: 'appointment',
      entityId: id,
      details: { from: row.status, to: status },
      createdAt: timestamp,
    });
    revision = bumpRevision(db);
  });
  hub.broadcast(revision);
  return getAppointmentView(db, id);
}

export interface CheckInResult {
  ticket: {
    number: string;
    day: string;
    petName: string;
    type: 'appointment';
    position: number;
    estimatedWait: WaitRange;
  };
}

export function checkInAppointment(
  db: Db,
  hub: RevisionHub,
  lookup: { code?: string; phone?: string },
  opts: { now?: Date; clinicTz?: string } = {},
): CheckInResult {
  const now = opts.now ?? new Date();
  const clinicTz = opts.clinicTz ?? 'UTC';
  const timestamp = nowIso(now);
  const day = clinicDateString(now, clinicTz);
  let ticketId = 0;
  let revision = 0;

  inTransaction(db, () => {
    let appointment: AppointmentRow | undefined;
    if (lookup.code) {
      appointment = db
        .prepare(`${APPOINTMENT_SELECT} WHERE a.code = ?`)
        .get(lookup.code) as AppointmentRow | undefined;
      if (!appointment) {
        throw new AppError(404, 'APPOINTMENT_NOT_FOUND', 'Appointment not found');
      }
      if (appointment.status === 'checked_in') {
        throw new AppError(409, 'APPOINTMENT_ALREADY_CHECKED_IN', 'Appointment is already checked in');
      }
      if (appointment.status !== 'booked') {
        throw new AppError(404, 'APPOINTMENT_NOT_FOUND', 'Appointment not found');
      }
    } else {
      const candidates = db
        .prepare(`${APPOINTMENT_SELECT} WHERE a.phone = ? ORDER BY a.scheduled_at ASC, a.id ASC`)
        .all(lookup.phone ?? '') as unknown as AppointmentRow[];
      const booked = candidates.filter((c) => c.status === 'booked');
      if (booked.length === 0) {
        if (candidates.some((c) => c.status === 'checked_in')) {
          throw new AppError(409, 'APPOINTMENT_ALREADY_CHECKED_IN', 'Appointment is already checked in');
        }
        throw new AppError(404, 'APPOINTMENT_NOT_FOUND', 'Appointment not found');
      }
      const today = booked.filter(
        (c) => clinicDateString(new Date(c.scheduled_at), clinicTz) === day,
      );
      const future = booked.filter((c) => new Date(c.scheduled_at).getTime() >= now.getTime());
      appointment = today[0] ?? future[0];
      if (!appointment) {
        throw new AppError(404, 'APPOINTMENT_NOT_FOUND', 'Appointment not found');
      }
    }

    const number = allocateDailyNumber(db, day);
    const code = allocateTicketCode(db, day, appointment.visit_reason_prefix);
    const arrivalSeq = nextArrivalSeq(db);
    const insert = db
      .prepare(
        `INSERT INTO tickets
           (day, number, code, type, priority, visit_reason, pet_name, owner_name, status, appointment_id, arrival_seq, created_at, updated_at)
         VALUES (?, ?, ?, 'appointment', 'standard', ?, ?, ?, 'waiting', ?, ?, ?, ?)`,
      )
      .run(
        day,
        number,
        code,
        appointment.visit_reason_name,
        appointment.pet_name,
        appointment.owner_name,
        appointment.id,
        arrivalSeq,
        timestamp,
        timestamp,
      );
    ticketId = Number(insert.lastInsertRowid);
    db.prepare(
      `INSERT INTO ticket_events (ticket_id, action, from_status, to_status, actor_user_id, note, created_at)
       VALUES (?, 'created', NULL, 'waiting', NULL, NULL, ?)`,
    ).run(ticketId, timestamp);
    db.prepare("UPDATE appointments SET status = 'checked_in', ticket_id = ? WHERE id = ?").run(
      ticketId,
      appointment.id,
    );
    writeAudit(db, {
      actorUserId: null,
      action: 'ticket_created',
      entityType: 'ticket',
      entityId: ticketId,
      details: { number: code, day, source: 'appointment', appointmentId: appointment.id },
      createdAt: timestamp,
    });
    writeAudit(db, {
      actorUserId: null,
      action: 'appointment_checked_in',
      entityType: 'appointment',
      entityId: appointment.id,
      details: { ticketId, number: code },
      createdAt: timestamp,
    });
    revision = bumpRevision(db);
  });
  hub.broadcast(revision);

  const row = getTicketById(db, ticketId);
  if (!row) throw new AppError(500, 'INTERNAL_ERROR', 'Ticket could not be loaded');
  const position = positionOfWaitingTicket(db, ticketId, appointmentsBeforeWalkins(db), day);
  return {
    ticket: {
      number: row.code,
      day: row.day,
      petName: row.pet_name,
      type: 'appointment',
      position,
      estimatedWait: waitEstimateForPosition(db, position),
    },
  };
}
