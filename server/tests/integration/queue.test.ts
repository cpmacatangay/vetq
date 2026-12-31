import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.ts';
import type { Db } from '../../src/db.ts';
import { createSession, createUser } from '../../src/services/auth.ts';
import { makeConfig, makeDb } from '../helpers.ts';

interface Ctx {
  app: FastifyInstance;
  db: Db;
  admin: { id: number; cookie: string; displayName: string };
  recep: { id: number; cookie: string; displayName: string };
  clin: { id: number; cookie: string; displayName: string };
}

let ctx: Ctx;

function makeUser(db: Db, role: 'admin' | 'receptionist' | 'clinical') {
  const username = role === 'receptionist' ? 'recep' : role === 'clinical' ? 'clin' : 'admin';
  const displayName = `${role} user`;
  const user = createUser(db, { username, displayName, role, password: 'password123' });
  const session = createSession(db, user.id);
  return { id: user.id, displayName, cookie: `vetq_session=${session.token}` };
}

beforeEach(async () => {
  const db = makeDb('UTC');
  const app = buildApp({ db, config: makeConfig({ clinicTz: 'UTC' }), staticDir: null });
  await app.ready();
  ctx = {
    app,
    db,
    admin: makeUser(db, 'admin'),
    recep: makeUser(db, 'receptionist'),
    clin: makeUser(db, 'clinical'),
  };
});

afterEach(async () => {
  await ctx.app.close();
  ctx.db.close();
});

async function addWalkIn(cookie: string, petName = 'Luna', ownerName = 'Owner') {
  return ctx.app.inject({
    method: 'POST',
    url: '/api/tickets',
    headers: { cookie },
    payload: { visitReasonId: 1, petName, ownerName },
  });
}

async function postAction(ticketId: number, action: string, cookie: string, payload?: unknown) {
  return ctx.app.inject({
    method: 'POST',
    url: `/api/tickets/${ticketId}/${action}`,
    headers: { cookie },
    payload: payload as never,
  });
}

async function callNext(cookie: string, roomId = 1, confirmOccupied?: boolean) {
  return ctx.app.inject({
    method: 'POST',
    url: '/api/queue/call-next',
    headers: { cookie },
    payload: { roomId, ...(confirmOccupied === undefined ? {} : { confirmOccupied }) },
  });
}

async function getQueue(cookie: string) {
  const res = await ctx.app.inject({ method: 'GET', url: '/api/queue', headers: { cookie } });
  expect(res.statusCode).toBe(200);
  return res.json();
}

async function seedTicket(cookie: string, petName: string) {
  const res = await addWalkIn(cookie, petName);
  expect(res.statusCode).toBe(201);
  return res.json().ticket as { id: number; number: string };
}

function addRoom(name: string, sortOrder: number): number {
  const result = ctx.db
    .prepare("INSERT INTO rooms (name, active, sort_order, created_at) VALUES (?, 1, ?, 'now')")
    .run(name, sortOrder);
  return Number(result.lastInsertRowid);
}

describe('staff console walk-in and queue snapshot', () => {
  it('requires authentication and the right role for console walk-ins', async () => {
    const anon = await ctx.app.inject({ method: 'GET', url: '/api/queue' });
    expect(anon.statusCode).toBe(401);
    expect(anon.json().error.code).toBe('UNAUTHENTICATED');

    const forbidden = await addWalkIn(ctx.clin.cookie, 'Luna', 'Ana');
    expect(forbidden.statusCode).toBe(403);
    expect(forbidden.json().error.code).toBe('FORBIDDEN');

    const created = await addWalkIn(ctx.recep.cookie, 'Luna', 'Ana');
    expect(created.statusCode).toBe(201);
    const ticket = created.json().ticket;
    expect(ticket).toMatchObject({
      number: 'C01',
      type: 'walk_in',
      priority: 'standard',
      urgentReason: null,
      visitReason: 'Consultation',
      petName: 'Luna',
      ownerName: 'Ana',
      status: 'waiting',
      roomId: null,
      roomName: null,
      appointmentCode: null,
      recallCount: 0,
      calledAt: null,
      waitMinutes: 0,
    });
    expect(typeof ticket.id).toBe('number');
    expect(typeof ticket.day).toBe('string');
    expect(typeof ticket.createdAt).toBe('string');

    const missingPet = await ctx.app.inject({
      method: 'POST',
      url: '/api/tickets',
      headers: { cookie: ctx.recep.cookie },
      payload: { visitReasonId: 1, ownerName: 'Ana' },
    });
    expect(missingPet.statusCode).toBe(400);
    expect(missingPet.json().error.details[0].field).toBe('petName');

    const badReason = await ctx.app.inject({
      method: 'POST',
      url: '/api/tickets',
      headers: { cookie: ctx.recep.cookie },
      payload: { visitReasonId: 999, petName: 'Luna', ownerName: 'Ana' },
    });
    expect(badReason.statusCode).toBe(400);
    expect(badReason.json().error.details[0].field).toBe('visitReasonId');
  });

  it('returns the ordered live queue snapshot with room active tickets', async () => {
    const first = await seedTicket(ctx.recep.cookie, 'Luna');
    const second = await seedTicket(ctx.recep.cookie, 'Milo');
    const third = await seedTicket(ctx.recep.cookie, 'Coco');

    const before = await getQueue(ctx.recep.cookie);
    expect(before.waiting.map((t: { number: string }) => t.number)).toEqual(['C01', 'C02', 'C03']);
    expect(before.waitingCount).toBe(3);
    expect(before.onHold).toEqual([]);
    expect(before.inService).toEqual([]);
    expect(before.rooms).toHaveLength(1);
    expect(before.rooms[0]).toMatchObject({ id: 1, name: 'Room 1', active: true, activeTickets: [] });

    const called = await callNext(ctx.recep.cookie, 1);
    expect(called.statusCode).toBe(200);
    expect(called.json().ticket).toMatchObject({
      id: first.id,
      status: 'called',
      roomId: 1,
      roomName: 'Room 1',
    });
    expect(called.json().ticket.calledAt).toBeTruthy();
    expect(called.json().ticket.waitMinutes).toBeGreaterThanOrEqual(0);

    const afterCall = await getQueue(ctx.recep.cookie);
    expect(afterCall.revision).toBeGreaterThan(before.revision);
    expect(afterCall.waiting.map((t: { number: string }) => t.number)).toEqual(['C02', 'C03']);
    expect(afterCall.waitingCount).toBe(2);
    expect(afterCall.rooms[0].activeTickets).toMatchObject([
      {
        id: first.id,
        number: 'C01',
        petName: 'Luna',
        status: 'called',
        ownerName: expect.any(String),
        visitReason: expect.any(String),
        type: expect.any(String),
        priority: expect.any(String),
        waitMinutes: expect.any(Number),
      },
    ]);

    const started = await postAction(first.id, 'start', ctx.clin.cookie);
    expect(started.statusCode).toBe(200);
    expect(started.json().ticket.status).toBe('in_service');
    const afterStart = await getQueue(ctx.recep.cookie);
    expect(afterStart.inService.map((t: { id: number }) => t.id)).toEqual([first.id]);
    expect(afterStart.rooms[0].activeTickets[0].status).toBe('in_service');
    expect(second.id).toBeTruthy();
    expect(third.id).toBeTruthy();
  });
});

describe('call-next atomicity and occupied-room warning', () => {
  it('claims the single waiting ticket exactly once under simultaneous calls', async () => {
    const ticket = await seedTicket(ctx.recep.cookie, 'Luna');
    const room2 = addRoom('Room 2', 2);
    const [a, b] = await Promise.all([callNext(ctx.recep.cookie, 1), callNext(ctx.clin.cookie, room2)]);
    const codes = [a.statusCode, b.statusCode].sort();
    expect(codes).toEqual([200, 404]);
    const failed = a.statusCode === 404 ? a : b;
    expect(failed.json().error.code).toBe('NO_WAITING_TICKETS');
    const queue = await getQueue(ctx.recep.cookie);
    const active = queue.rooms.flatMap((r: { activeTickets: Array<{ id: number }> }) => r.activeTickets);
    expect(active).toMatchObject([{ id: ticket.id, number: 'C01', petName: 'Luna', status: 'called' }]);
  });

  it('gives simultaneous staff distinct tickets when two are waiting', async () => {
    await seedTicket(ctx.recep.cookie, 'Luna');
    await seedTicket(ctx.recep.cookie, 'Milo');
    const room2 = addRoom('Room 2', 2);
    const [a, b] = await Promise.all([callNext(ctx.recep.cookie, 1), callNext(ctx.clin.cookie, room2)]);
    expect([a.statusCode, b.statusCode]).toEqual([200, 200]);
    expect(a.json().ticket.id).not.toBe(b.json().ticket.id);
    const empty = await callNext(ctx.recep.cookie, 1);
    expect(empty.statusCode).toBe(404);
    expect(empty.json().error.code).toBe('NO_WAITING_TICKETS');
  });

  it('warns on an occupied room unless confirmOccupied is set', async () => {
    const first = await seedTicket(ctx.recep.cookie, 'Luna');
    const second = await seedTicket(ctx.recep.cookie, 'Milo');
    await seedTicket(ctx.recep.cookie, 'Coco');
    expect((await callNext(ctx.recep.cookie, 1)).statusCode).toBe(200);

    const blocked = await callNext(ctx.clin.cookie, 1);
    expect(blocked.statusCode).toBe(409);
    const err = blocked.json().error;
    expect(err.code).toBe('ROOM_OCCUPIED');
    expect(err.details).toEqual({
      room: { id: 1, name: 'Room 1' },
      activeTickets: [{ id: first.id, number: 'C01', petName: 'Luna', status: 'called' }],
    });

    const confirmed = await callNext(ctx.clin.cookie, 1, true);
    expect(confirmed.statusCode).toBe(200);
    expect(confirmed.json().ticket.id).toBe(second.id);
    const queue = await getQueue(ctx.recep.cookie);
    expect(queue.rooms[0].activeTickets.map((t: { id: number }) => t.id)).toEqual([
      first.id,
      second.id,
    ]);
    const event = ctx.db
      .prepare("SELECT note FROM ticket_events WHERE ticket_id = ? AND action = 'called'")
      .get(second.id) as { note: string | null };
    expect(event.note).toBe('confirmed occupied room');

    const audits = ctx.db
      .prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'ticket_called'")
      .get() as { n: number };
    expect(audits.n).toBe(2);

    // In-service ticket also occupies the room.
    await postAction(first.id, 'start', ctx.clin.cookie);
    const third = (await getQueue(ctx.recep.cookie)).waiting[0] as { id: number };
    const blockedByService = await callNext(ctx.admin.cookie, 1);
    expect(blockedByService.statusCode).toBe(409);
    expect(blockedByService.json().error.details.activeTickets).toHaveLength(2);
    expect(third.id).toBeGreaterThan(0);
  });

  it('validates room ids and requires an active room', async () => {
    await seedTicket(ctx.recep.cookie, 'Luna');
    const inactive = addRoom('Room X', 3);
    ctx.db.prepare('UPDATE rooms SET active = 0 WHERE id = ?').run(inactive);
    const bad = await callNext(ctx.recep.cookie, inactive);
    expect(bad.statusCode).toBe(400);
    expect(bad.json().error.details[0].field).toBe('roomId');
    const unknown = await callNext(ctx.recep.cookie, 999);
    expect(unknown.statusCode).toBe(400);
  });
});

describe('ticket lifecycle actions', () => {
  it('recalls with refreshed call time and count, rejecting waiting tickets', async () => {
    const ticket = await seedTicket(ctx.recep.cookie, 'Luna');
    const waitingRecall = await postAction(ticket.id, 'recall', ctx.clin.cookie);
    expect(waitingRecall.statusCode).toBe(409);
    expect(waitingRecall.json().error.code).toBe('INVALID_TRANSITION');

    await callNext(ctx.recep.cookie, 1);
    ctx.db.prepare("UPDATE tickets SET called_at = '2020-01-01T00:00:00.000Z' WHERE id = ?").run(ticket.id);

    const recalled = await postAction(ticket.id, 'recall', ctx.clin.cookie);
    expect(recalled.statusCode).toBe(200);
    expect(recalled.json().ticket.recallCount).toBe(1);
    expect(new Date(recalled.json().ticket.calledAt).getTime()).toBeGreaterThan(
      new Date('2020-01-01T00:00:00.000Z').getTime(),
    );
    const again = await postAction(ticket.id, 'recall', ctx.recep.cookie);
    expect(again.json().ticket.recallCount).toBe(2);
    const events = ctx.db
      .prepare("SELECT COUNT(*) AS n FROM ticket_events WHERE ticket_id = ? AND action = 'recalled'")
      .get(ticket.id) as { n: number };
    expect(events.n).toBe(2);
    const audit = ctx.db
      .prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'ticket_recalled'")
      .get() as { n: number };
    expect(audit.n).toBe(2);
  });

  it('allows receptionist to start a called ticket while only clinical and admin can complete', async () => {
    const first = await seedTicket(ctx.recep.cookie, 'Luna');
    const second = await seedTicket(ctx.recep.cookie, 'Milo');
    await callNext(ctx.recep.cookie, 1);

    const started = await postAction(first.id, 'start', ctx.recep.cookie);
    expect(started.statusCode).toBe(200);
    expect(started.json().ticket.status).toBe('in_service');
    const row = ctx.db
      .prepare('SELECT service_started_at FROM tickets WHERE id = ?')
      .get(first.id) as { service_started_at: string | null };
    expect(row.service_started_at).toBeTruthy();

    expect((await postAction(first.id, 'complete', ctx.recep.cookie)).statusCode).toBe(403);
    const completed = await postAction(first.id, 'complete', ctx.admin.cookie);
    expect(completed.statusCode).toBe(200);
    expect(completed.json().ticket.status).toBe('completed');
    const doneRow = ctx.db
      .prepare('SELECT completed_at FROM tickets WHERE id = ?')
      .get(first.id) as { completed_at: string | null };
    expect(doneRow.completed_at).toBeTruthy();

    const again = await postAction(first.id, 'complete', ctx.clin.cookie);
    expect(again.statusCode).toBe(409);
    expect(again.json().error.code).toBe('INVALID_TRANSITION');
    const startWaiting = await postAction(second.id, 'start', ctx.clin.cookie);
    expect(startWaiting.statusCode).toBe(409);
    await callNext(ctx.recep.cookie, 1);
    const startedByClinic = await postAction(second.id, 'start', ctx.clin.cookie);
    expect(startedByClinic.statusCode).toBe(200);
  });

  it('handles skip, no-show, hold and return to the original queue position', async () => {
    const first = await seedTicket(ctx.recep.cookie, 'Luna');
    const second = await seedTicket(ctx.recep.cookie, 'Milo');
    await callNext(ctx.recep.cookie, 1);

    const skipped = await postAction(first.id, 'skip', ctx.recep.cookie, { note: 'parking the car' });
    expect(skipped.statusCode).toBe(200);
    expect(skipped.json().ticket).toMatchObject({ status: 'skipped', roomId: null, roomName: null });
    const skipEvent = ctx.db
      .prepare("SELECT note FROM ticket_events WHERE ticket_id = ? AND action = 'skipped'")
      .get(first.id) as { note: string | null };
    expect(skipEvent.note).toBe('parking the car');

    const returned = await postAction(first.id, 'return', ctx.clin.cookie);
    expect(returned.statusCode).toBe(200);
    expect(returned.json().ticket.status).toBe('waiting');
    const queueAfterReturn = await getQueue(ctx.recep.cookie);
    expect(queueAfterReturn.waiting.map((t: { id: number }) => t.id)).toEqual([first.id, second.id]);

    await callNext(ctx.recep.cookie, 1);
    const held = await postAction(first.id, 'hold', ctx.admin.cookie);
    expect(held.statusCode).toBe(200);
    expect(held.json().ticket.status).toBe('on_hold');
    const withHold = await getQueue(ctx.recep.cookie);
    expect(withHold.onHold.map((t: { id: number }) => t.id)).toEqual([first.id]);
    expect((await postAction(first.id, 'return', ctx.recep.cookie)).json().ticket.status).toBe(
      'waiting',
    );

    await callNext(ctx.recep.cookie, 1);
    const noShow = await postAction(first.id, 'no-show', ctx.clin.cookie);
    expect(noShow.statusCode).toBe(200);
    expect(noShow.json().ticket.status).toBe('no_show');
    expect(noShow.json().ticket.roomId).toBeNull();
    expect((await postAction(first.id, 'return', ctx.recep.cookie)).statusCode).toBe(200);

    const skipWaiting = await postAction(second.id, 'skip', ctx.clin.cookie);
    expect(skipWaiting.statusCode).toBe(409);
    await callNext(ctx.recep.cookie, 1);
    const returnCalled = await postAction(first.id, 'return', ctx.clin.cookie);
    expect(returnCalled.statusCode).toBe(409);
    expect(returnCalled.json().error.code).toBe('INVALID_TRANSITION');
  });

  it('enforces cancel rules and roles', async () => {
    const waiting = await seedTicket(ctx.recep.cookie, 'Luna');
    const forbidden = await postAction(waiting.id, 'cancel', ctx.clin.cookie);
    expect(forbidden.statusCode).toBe(403);
    const cancelledWaiting = await postAction(waiting.id, 'cancel', ctx.recep.cookie);
    expect(cancelledWaiting.statusCode).toBe(200);
    expect(cancelledWaiting.json().ticket.status).toBe('cancelled');

    const called = await seedTicket(ctx.recep.cookie, 'Milo');
    await callNext(ctx.recep.cookie, 1);
    const cancelledCalled = await postAction(called.id, 'cancel', ctx.admin.cookie);
    expect(cancelledCalled.json().ticket).toMatchObject({ status: 'cancelled', roomId: null });

    const held = await seedTicket(ctx.recep.cookie, 'Coco');
    await callNext(ctx.recep.cookie, 1);
    await postAction(held.id, 'hold', ctx.recep.cookie);
    const cancelledHeld = await postAction(held.id, 'cancel', ctx.recep.cookie);
    expect(cancelledHeld.statusCode).toBe(200);
    expect(cancelledHeld.json().ticket.status).toBe('cancelled');

    const inService = await seedTicket(ctx.recep.cookie, 'Toby');
    await callNext(ctx.recep.cookie, 1);
    await postAction(inService.id, 'start', ctx.clin.cookie);
    const invalid = await postAction(inService.id, 'cancel', ctx.recep.cookie);
    expect(invalid.statusCode).toBe(409);
    expect(invalid.json().error.code).toBe('INVALID_TRANSITION');

    const twice = await postAction(waiting.id, 'cancel', ctx.recep.cookie);
    expect(twice.statusCode).toBe(409);
  });
});

describe('ticket history, detail and filters', () => {
  it('returns detail with ordered events, rooms, actors and notes', async () => {
    const ticket = await seedTicket(ctx.recep.cookie, 'Luna');
    await callNext(ctx.recep.cookie, 1);
    const res = await ctx.app.inject({
      method: 'GET',
      url: `/api/tickets/${ticket.id}`,
      headers: { cookie: ctx.clin.cookie },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.ticket.id).toBe(ticket.id);
    expect(body.events.map((e: { action: string }) => e.action)).toEqual(['created', 'called']);
    expect(body.events[0]).toMatchObject({
      fromStatus: null,
      toStatus: 'waiting',
      roomName: null,
      actorName: ctx.recep.displayName,
      note: null,
    });
    expect(body.events[1]).toMatchObject({
      action: 'called',
      fromStatus: 'waiting',
      toStatus: 'called',
      roomName: 'Room 1',
      actorName: ctx.recep.displayName,
    });
    expect(typeof body.events[1].createdAt).toBe('string');

    const missing = await ctx.app.inject({
      method: 'GET',
      url: '/api/tickets/9999',
      headers: { cookie: ctx.clin.cookie },
    });
    expect(missing.statusCode).toBe(404);
  });

  it('lists today by default with status, search, and day filters plus archived tickets', async () => {
    const luna = await seedTicket(ctx.recep.cookie, 'Luna');
    await seedTicket(ctx.recep.cookie, 'Milo');
    await callNext(ctx.recep.cookie, 1);
    ctx.db
      .prepare(
        `INSERT INTO tickets (day, number, code, type, priority, visit_reason, pet_name, owner_name, status, arrival_seq, created_at, updated_at, archived_at)
         VALUES ('2000-01-01', 5, 'K05', 'walk_in', 'standard', 'Check-up', 'Old', 'Owner', 'waiting', 999, 'x', 'x', 'x')`,
      )
      .run();

    const all = await ctx.app.inject({
      method: 'GET',
      url: '/api/tickets',
      headers: { cookie: ctx.clin.cookie },
    });
    expect(all.statusCode).toBe(200);
    expect(all.json().tickets).toHaveLength(2);

    const byStatus = await ctx.app.inject({
      method: 'GET',
      url: '/api/tickets?status=waiting',
      headers: { cookie: ctx.clin.cookie },
    });
    expect(byStatus.json().tickets.map((t: { petName: string }) => t.petName)).toEqual(['Milo']);

    const bySearch = await ctx.app.inject({
      method: 'GET',
      url: '/api/tickets?q=luna',
      headers: { cookie: ctx.clin.cookie },
    });
    expect(bySearch.json().tickets.map((t: { id: number }) => t.id)).toEqual([luna.id]);

    const byNumber = await ctx.app.inject({
      method: 'GET',
      url: '/api/tickets?q=C02',
      headers: { cookie: ctx.clin.cookie },
    });
    expect(byNumber.json().tickets.map((t: { number: string }) => t.number)).toEqual(['C02']);

    const byDay = await ctx.app.inject({
      method: 'GET',
      url: '/api/tickets?day=2000-01-01',
      headers: { cookie: ctx.clin.cookie },
    });
    expect(byDay.json().tickets.map((t: { petName: string }) => t.petName)).toEqual(['Old']);

    const badStatus = await ctx.app.inject({
      method: 'GET',
      url: '/api/tickets?status=bogus',
      headers: { cookie: ctx.clin.cookie },
    });
    expect(badStatus.statusCode).toBe(400);
    const badDay = await ctx.app.inject({
      method: 'GET',
      url: '/api/tickets?day=2026-02-30',
      headers: { cookie: ctx.clin.cookie },
    });
    expect(badDay.statusCode).toBe(400);
  });
});
