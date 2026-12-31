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
let admin: string;

beforeEach(async () => {
  db = makeDb('UTC');
  app = buildApp({ db, config: makeConfig({ clinicTz: 'UTC' }), staticDir: null });
  await app.ready();
  const mk = (role: 'admin' | 'receptionist' | 'clinical', username: string) => {
    const user = createUser(db, {
      username,
      displayName: `${role} user`,
      role,
      password: 'password123',
    });
    return `vetq_session=${createSession(db, user.id).token}`;
  };
  admin = mk('admin', 'admin');
  recep = mk('receptionist', 'recep');
  clin = mk('clinical', 'clin');
});

afterEach(async () => {
  await app.close();
  db.close();
});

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

async function setPriority(ticketId: number, cookie: string, payload: unknown) {
  return app.inject({
    method: 'POST',
    url: `/api/tickets/${ticketId}/priority`,
    headers: { cookie },
    payload: payload as never,
  });
}

async function waitingNumbers(cookie = recep): Promise<number[]> {
  const res = await app.inject({ method: 'GET', url: '/api/queue', headers: { cookie } });
  expect(res.statusCode).toBe(200);
  return res.json().waiting.map((t: { number: number }) => t.number);
}

describe('POST /api/tickets/{id}/priority', () => {
  it('requires a reason for urgent, validates input, and restricts to waiting tickets', async () => {
    const ticket = await addWalkIn('Luna');

    const anon = await app.inject({
      method: 'POST',
      url: `/api/tickets/${ticket.id}/priority`,
      payload: { priority: 'urgent', reason: 'Emergency' },
    });
    expect(anon.statusCode).toBe(401);

    const noReason = await setPriority(ticket.id, clin, { priority: 'urgent' });
    expect(noReason.statusCode).toBe(400);
    expect(noReason.json().error.code).toBe('VALIDATION_ERROR');
    expect(noReason.json().error.details[0].field).toBe('reason');

    const emptyReason = await setPriority(ticket.id, clin, { priority: 'urgent', reason: '' });
    expect(emptyReason.statusCode).toBe(400);
    expect(emptyReason.json().error.details[0].field).toBe('reason');

    const longReason = await setPriority(ticket.id, clin, {
      priority: 'urgent',
      reason: 'x'.repeat(201),
    });
    expect(longReason.statusCode).toBe(400);

    const badPriority = await setPriority(ticket.id, clin, { priority: 'super' });
    expect(badPriority.statusCode).toBe(400);
    expect(badPriority.json().error.details[0].field).toBe('priority');

    const urgent = await setPriority(ticket.id, clin, {
      priority: 'urgent',
      reason: 'Difficulty breathing',
    });
    expect(urgent.statusCode).toBe(200);
    expect(urgent.json().ticket).toMatchObject({
      id: ticket.id,
      priority: 'urgent',
      urgentReason: 'Difficulty breathing',
      status: 'waiting',
    });
    const row = db
      .prepare('SELECT priority, urgent_reason FROM tickets WHERE id = ?')
      .get(ticket.id) as { priority: string; urgent_reason: string | null };
    expect(row).toEqual({ priority: 'urgent', urgent_reason: 'Difficulty breathing' });
    const event = db
      .prepare(
        "SELECT action, to_status, note FROM ticket_events WHERE ticket_id = ? AND action = 'priority_changed' ORDER BY id DESC LIMIT 1",
      )
      .get(ticket.id) as { action: string; to_status: string; note: string | null };
    expect(event).toEqual({
      action: 'priority_changed',
      to_status: 'waiting',
      note: 'Difficulty breathing',
    });
    const audit = db
      .prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'ticket_priority_changed'")
      .get() as { n: number };
    expect(audit.n).toBe(1);

    const standard = await setPriority(ticket.id, recep, { priority: 'standard' });
    expect(standard.statusCode).toBe(200);
    expect(standard.json().ticket).toMatchObject({
      priority: 'standard',
      urgentReason: null,
    });

    await app.inject({
      method: 'POST',
      url: '/api/queue/call-next',
      headers: { cookie: recep },
      payload: { roomId: 1 },
    });
    const calledUrgent = await setPriority(ticket.id, admin, {
      priority: 'urgent',
      reason: 'Late emergency',
    });
    expect(calledUrgent.statusCode).toBe(409);
    expect(calledUrgent.json().error.code).toBe('INVALID_TRANSITION');
    const calledStandard = await setPriority(ticket.id, admin, { priority: 'standard' });
    expect(calledStandard.statusCode).toBe(409);
  });

  it('orders urgent tickets ahead of standard ones and FIFO among urgent tickets', async () => {
    const a = await addWalkIn('Alpha');
    const b = await addWalkIn('Bravo');
    const c = await addWalkIn('Charlie');
    expect(await waitingNumbers()).toEqual([a.number, b.number, c.number]);

    expect(
      (await setPriority(c.id, recep, { priority: 'urgent', reason: 'Critical' })).statusCode,
    ).toBe(200);
    expect(await waitingNumbers()).toEqual([c.number, a.number, b.number]);

    expect(
      (await setPriority(b.id, clin, { priority: 'urgent', reason: 'Critical' })).statusCode,
    ).toBe(200);
    // Urgent tickets are FIFO by original arrival: b arrived before c.
    expect(await waitingNumbers()).toEqual([b.number, c.number, a.number]);

    expect((await setPriority(b.id, admin, { priority: 'standard' })).statusCode).toBe(200);
    expect(await waitingNumbers()).toEqual([c.number, a.number, b.number]);
  });
});
