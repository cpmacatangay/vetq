import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.ts';
import type { Db } from '../../src/db.ts';
import { createSession, createUser } from '../../src/services/auth.ts';
import { makeConfig, makeDb } from '../helpers.ts';

let app: FastifyInstance;
let db: Db;
let recep: string;
let clin: string;

beforeEach(async () => {
  db = makeDb('UTC');
  app = buildApp({ db, config: makeConfig({ clinicTz: 'UTC' }), staticDir: null });
  await app.ready();
  const mk = (role: 'receptionist' | 'clinical', username: string) => {
    const user = createUser(db, {
      username,
      displayName: `${role} user`,
      role,
      password: 'password123',
    });
    return `vetq_session=${createSession(db, user.id).token}`;
  };
  recep = mk('receptionist', 'recep');
  clin = mk('clinical', 'clin');
});

afterEach(async () => {
  await app.close();
  db.close();
});

function isoAtDayOffset(offsetDays: number, hour = 12): string {
  const now = new Date();
  const utc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + offsetDays, hour, 0, 0, 0);
  return new Date(utc).toISOString();
}

function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

async function createAppointment(cookie: string, overrides: Record<string, unknown> = {}) {
  return app.inject({
    method: 'POST',
    url: '/api/appointments',
    headers: { cookie },
    payload: {
      code: 'AB12CD',
      scheduledAt: isoAtDayOffset(1),
      phone: '09171234567',
      petName: 'Luna',
      ownerName: 'Maria',
      visitReasonId: 1,
      ...overrides,
    },
  });
}

async function kioskCheckIn(payload: unknown) {
  return app.inject({
    method: 'POST',
    url: '/api/kiosk/appointments/check-in',
    payload: payload as never,
  });
}

async function addWalkIn(petName: string) {
  const res = await app.inject({
    method: 'POST',
    url: '/api/tickets',
    headers: { cookie: recep },
    payload: { visitReasonId: 1, petName, ownerName: 'Owner' },
  });
  expect(res.statusCode).toBe(201);
  return res.json().ticket as { id: number; number: number };
}

async function waitingTypes(cookie = recep): Promise<Array<{ number: number; type: string }>> {
  const res = await app.inject({ method: 'GET', url: '/api/queue', headers: { cookie } });
  expect(res.statusCode).toBe(200);
  return res.json().waiting.map((t: { number: number; type: string }) => ({
    number: t.number,
    type: t.type,
  }));
}

describe('staff appointments', () => {
  it('creates validated appointments with unique uppercase codes and optional phone', async () => {
    const anon = await createAppointment('');
    expect(anon.statusCode).toBe(401);
    const forbidden = await createAppointment(clin);
    expect(forbidden.statusCode).toBe(403);

    const created = await createAppointment(recep, {
      code: ' ab12cd ',
      phone: '+63 (917) 123-4567',
    });
    expect(created.statusCode).toBe(201);
    const appointment = created.json().appointment;
    expect(appointment).toMatchObject({
      code: 'AB12CD',
      phone: '639171234567',
      petName: 'Luna',
      ownerName: 'Maria',
      visitReason: 'Consultation',
      status: 'booked',
      ticketId: null,
      scheduledAt: isoAtDayOffset(1),
    });
    expect(typeof appointment.id).toBe('number');

    const duplicate = await createAppointment(recep, { code: 'ab12cd' });
    expect(duplicate.statusCode).toBe(409);
    expect(duplicate.json().error.code).toBe('DUPLICATE_CODE');

    const noPhone = await createAppointment(recep, { code: 'NO9999', phone: undefined });
    expect(noPhone.statusCode).toBe(201);
    expect(noPhone.json().appointment.phone).toBeNull();

    const badCode = await createAppointment(recep, { code: 'AB1' });
    expect(badCode.statusCode).toBe(400);
    expect(badCode.json().error.details[0].field).toBe('code');
    const badSchedule = await createAppointment(recep, { code: 'BAD001', scheduledAt: 'tomorrow' });
    expect(badSchedule.statusCode).toBe(400);
    expect(badSchedule.json().error.details[0].field).toBe('scheduledAt');
    const badPhone = await createAppointment(recep, { code: 'BAD002', phone: '12' });
    expect(badPhone.statusCode).toBe(400);
    expect(badPhone.json().error.details[0].field).toBe('phone');
    const badPet = await createAppointment(recep, { code: 'BAD003', petName: '' });
    expect(badPet.statusCode).toBe(400);
    expect(badPet.json().error.details[0].field).toBe('petName');
    const badReason = await createAppointment(recep, { code: 'BAD004', visitReasonId: 999 });
    expect(badReason.statusCode).toBe(400);
    expect(badReason.json().error.details[0].field).toBe('visitReasonId');

    const audit = db
      .prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'appointment_created'")
      .get() as { n: number };
    expect(audit.n).toBe(2);
  });

  it('auto-generates unique codes from the visit reason when no code is supplied', async () => {
    const first = await createAppointment(recep, { code: undefined, visitReasonId: 4 });
    expect(first.statusCode).toBe(201);
    const firstCode = first.json().appointment.code as string;
    expect(firstCode).toMatch(/^CHE[A-Z0-9]{4}$/);
    expect(first.json().appointment.visitReason).toBe('Check-up');

    const checkIn = await kioskCheckIn({ code: firstCode.toLowerCase() });
    expect(checkIn.statusCode).toBe(201);

    const second = await createAppointment(recep, { code: undefined, visitReasonId: 2 });
    expect(second.statusCode).toBe(201);
    expect(second.json().appointment.code).toMatch(/^VAC[A-Z0-9]{4}$/);

    const third = await createAppointment(recep, { code: undefined, visitReasonId: 4 });
    expect(third.statusCode).toBe(201);
    expect(third.json().appointment.code).not.toBe(firstCode);

    const audit = db
      .prepare("SELECT details FROM audit_log WHERE action = 'appointment_created' ORDER BY id DESC LIMIT 1")
      .get() as { details: string };
    expect(JSON.parse(audit.details).code).toBe(third.json().appointment.code);
  });

  it('lists appointments for staff with inclusive date range filters', async () => {
    const today = isoAtDayOffset(0);
    await createAppointment(recep, { code: 'TODAY1', scheduledAt: today });
    await createAppointment(recep, { code: 'WEEK1', scheduledAt: isoAtDayOffset(7) });

    const all = await app.inject({
      method: 'GET',
      url: '/api/appointments',
      headers: { cookie: clin },
    });
    expect(all.statusCode).toBe(200);
    expect(all.json().appointments.map((a: { code: string }) => a.code).sort()).toEqual([
      'TODAY1',
      'WEEK1',
    ]);

    const day = todayUtc();
    const filtered = await app.inject({
      method: 'GET',
      url: `/api/appointments?from=${day}&to=${day}`,
      headers: { cookie: clin },
    });
    expect(filtered.statusCode).toBe(200);
    expect(filtered.json().appointments.map((a: { code: string }) => a.code)).toEqual(['TODAY1']);

    const badRange = await app.inject({
      method: 'GET',
      url: '/api/appointments?from=2026-02-30',
      headers: { cookie: clin },
    });
    expect(badRange.statusCode).toBe(400);
  });

  it('updates appointment status only from booked, honouring roles', async () => {
    const created = await createAppointment(recep, { code: 'PATCH1' });
    const id = created.json().appointment.id as number;

    const forbidden = await app.inject({
      method: 'PATCH',
      url: `/api/appointments/${id}`,
      headers: { cookie: clin },
      payload: { status: 'cancelled' },
    });
    expect(forbidden.statusCode).toBe(403);

    const invalidStatus = await app.inject({
      method: 'PATCH',
      url: `/api/appointments/${id}`,
      headers: { cookie: recep },
      payload: { status: 'booked' },
    });
    expect(invalidStatus.statusCode).toBe(400);

    const noShow = await app.inject({
      method: 'PATCH',
      url: `/api/appointments/${id}`,
      headers: { cookie: recep },
      payload: { status: 'no_show' },
    });
    expect(noShow.statusCode).toBe(200);
    expect(noShow.json().appointment.status).toBe('no_show');

    const again = await app.inject({
      method: 'PATCH',
      url: `/api/appointments/${id}`,
      headers: { cookie: recep },
      payload: { status: 'cancelled' },
    });
    expect(again.statusCode).toBe(409);
    expect(again.json().error.code).toBe('INVALID_TRANSITION');

    const missing = await app.inject({
      method: 'PATCH',
      url: '/api/appointments/9999',
      headers: { cookie: recep },
      payload: { status: 'cancelled' },
    });
    expect(missing.statusCode).toBe(404);
  });
});

describe('kiosk appointment check-in', () => {
  it('checks in by code exactly once and issues an appointment ticket', async () => {
    await createAppointment(recep, { code: 'CHK123', scheduledAt: isoAtDayOffset(0) });

    const bad = await kioskCheckIn({});
    expect(bad.statusCode).toBe(400);
    const both = await kioskCheckIn({ code: 'CHK123', phone: '09171234567' });
    expect(both.statusCode).toBe(400);
    const badCode = await kioskCheckIn({ code: 'X' });
    expect(badCode.statusCode).toBe(400);

    const res = await kioskCheckIn({ code: 'chk123' });
    expect(res.statusCode).toBe(201);
    expect(res.json().ticket).toEqual({
      number: 'C01',
      day: todayUtc(),
      petName: 'Luna',
      type: 'appointment',
      position: 1,
      estimatedWait: { minMinutes: 0, maxMinutes: 0 },
    });

    const ticketRow = db.prepare('SELECT * FROM tickets WHERE number = 1').get() as {
      type: string;
      status: string;
      visit_reason: string;
      appointment_id: number | null;
    };
    expect(ticketRow).toMatchObject({
      type: 'appointment',
      status: 'waiting',
      visit_reason: 'Consultation',
    });
    expect(ticketRow.appointment_id).toBeTruthy();
    const appt = db
      .prepare('SELECT status, ticket_id FROM appointments WHERE code = ?')
      .get('CHK123') as { status: string; ticket_id: number | null };
    expect(appt.status).toBe('checked_in');
    expect(appt.ticket_id).toBeTruthy();

    const second = await kioskCheckIn({ code: 'CHK123' });
    expect(second.statusCode).toBe(409);
    expect(second.json().error.code).toBe('APPOINTMENT_ALREADY_CHECKED_IN');

    const unknown = await kioskCheckIn({ code: 'NOPE99' });
    expect(unknown.statusCode).toBe(404);
    expect(unknown.json().error.code).toBe('APPOINTMENT_NOT_FOUND');
  });

  it('issues appointment tickets with the visit reason prefix', async () => {
    await createAppointment(recep, {
      code: 'GRO1',
      visitReasonId: 3,
      scheduledAt: isoAtDayOffset(0),
    });
    const res = await kioskCheckIn({ code: 'GRO1' });
    expect(res.statusCode).toBe(201);
    expect(res.json().ticket.number).toBe('G01');
  });

  it('resolves phone lookups to the earliest booking today, then later today, then upcoming', async () => {
    const phone = '09170000001';
    await createAppointment(recep, {
      code: 'TODAYA',
      phone,
      scheduledAt: isoAtDayOffset(0, 15),
      petName: 'Second',
    });
    await createAppointment(recep, {
      code: 'TODAYB',
      phone,
      scheduledAt: isoAtDayOffset(0, 9),
      petName: 'First',
    });
    await createAppointment(recep, {
      code: 'TOMOR1',
      phone,
      scheduledAt: isoAtDayOffset(1, 10),
      petName: 'Third',
    });

    const first = await kioskCheckIn({ phone });
    expect(first.statusCode).toBe(201);
    expect(first.json().ticket.petName).toBe('First');
    const second = await kioskCheckIn({ phone });
    expect(second.statusCode).toBe(201);
    expect(second.json().ticket.petName).toBe('Second');
    const third = await kioskCheckIn({ phone });
    expect(third.statusCode).toBe(201);
    expect(third.json().ticket.petName).toBe('Third');

    const fourth = await kioskCheckIn({ phone });
    expect(fourth.statusCode).toBe(409);
    expect(fourth.json().error.code).toBe('APPOINTMENT_ALREADY_CHECKED_IN');
  });

  it('returns 404 for an unknown phone and 400 for a malformed one', async () => {
    const bad = await kioskCheckIn({ phone: '12' });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().error.details[0].field).toBe('phone');
    const unknown = await kioskCheckIn({ phone: '09179999999' });
    expect(unknown.statusCode).toBe(404);
  });

  it('orders appointment tickets ahead of walk-ins while the policy is enabled and by arrival when disabled', async () => {
    const walkIn = await addWalkIn('WalkFirst');
    await createAppointment(recep, { code: 'ORD001', scheduledAt: isoAtDayOffset(0) });
    const checkIn = await kioskCheckIn({ code: 'ORD001' });
    expect(checkIn.statusCode).toBe(201);
    const appointmentTicket = checkIn.json().ticket as { number: string };

    let waiting = await waitingTypes();
    expect(waiting).toEqual([
      { number: appointmentTicket.number, type: 'appointment' },
      { number: walkIn.number, type: 'walk_in' },
    ]);

    db.prepare("UPDATE clinic_settings SET value = 'false' WHERE key = 'appointments_before_walkins'").run();
    const walkIn2 = await addWalkIn('WalkSecond');
    await createAppointment(recep, { code: 'ORD002', scheduledAt: isoAtDayOffset(0) });
    const checkIn2 = await kioskCheckIn({ code: 'ORD002' });
    expect(checkIn2.statusCode).toBe(201);
    const secondAppointment = checkIn2.json().ticket as { number: string };

    waiting = await waitingTypes();
    expect(waiting.map((t) => t.number)).toEqual([
      walkIn.number,
      appointmentTicket.number,
      walkIn2.number,
      secondAppointment.number,
    ]);
  });
});
