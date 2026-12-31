import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.ts';
import type { Db } from '../../src/db.ts';
import { createSession, createUser } from '../../src/services/auth.ts';
import { makeConfig, makeDb } from '../helpers.ts';

interface StaffSession {
  id: number;
  displayName: string;
  cookie: string;
}

let app: FastifyInstance;
let db: Db;
let admin: StaffSession;
let recep: StaffSession;
let clin: StaffSession;

beforeEach(async () => {
  db = makeDb('UTC');
  app = buildApp({ db, config: makeConfig({ clinicTz: 'UTC' }), staticDir: null });
  await app.ready();
  const mk = (role: 'admin' | 'receptionist' | 'clinical', username: string, displayName: string) => {
    const user = createUser(db, { username, displayName, role, password: 'password123' });
    return {
      id: user.id,
      displayName,
      cookie: `vetq_session=${createSession(db, user.id).token}`,
    };
  };
  admin = mk('admin', 'admin', 'Admin User');
  recep = mk('receptionist', 'recep', 'Recep User');
  clin = mk('clinical', 'clin', 'Clinical User');
});

afterEach(async () => {
  await app.close();
  db.close();
});

async function createRoom(name: string): Promise<number> {
  const res = await app.inject({
    method: 'POST',
    url: '/api/admin/rooms',
    headers: { cookie: admin.cookie },
    payload: { name },
  });
  expect(res.statusCode).toBe(201);
  return res.json().room.id as number;
}

async function setRoomActive(id: number, active: boolean): Promise<void> {
  const res = await app.inject({
    method: 'PATCH',
    url: `/api/admin/rooms/${id}`,
    headers: { cookie: admin.cookie },
    payload: { active },
  });
  expect(res.statusCode).toBe(200);
}

async function addWalkIn(petName: string) {
  const res = await app.inject({
    method: 'POST',
    url: '/api/tickets',
    headers: { cookie: recep.cookie },
    payload: { visitReasonId: 1, petName, ownerName: 'Owner' },
  });
  expect(res.statusCode).toBe(201);
  return res.json().ticket as { id: number; number: string };
}

async function callNext(cookie: string, roomId = 1) {
  return app.inject({
    method: 'POST',
    url: '/api/queue/call-next',
    headers: { cookie },
    payload: { roomId },
  });
}

async function transfer(
  ticketId: number,
  cookie: string,
  payload: Record<string, unknown>,
) {
  return app.inject({
    method: 'POST',
    url: `/api/tickets/${ticketId}/transfer`,
    headers: { cookie },
    payload,
  });
}

async function postAction(ticketId: number, action: string, cookie: string) {
  return app.inject({
    method: 'POST',
    url: `/api/tickets/${ticketId}/${action}`,
    headers: { cookie },
    payload: {},
  });
}

async function getDetail(ticketId: number) {
  const res = await app.inject({
    method: 'GET',
    url: `/api/tickets/${ticketId}`,
    headers: { cookie: clin.cookie },
  });
  expect(res.statusCode).toBe(200);
  return res.json();
}

async function getQueue() {
  const res = await app.inject({ method: 'GET', url: '/api/queue', headers: { cookie: recep.cookie } });
  expect(res.statusCode).toBe(200);
  return res.json();
}

describe('POST /api/tickets/{id}/transfer', () => {
  it('transfers a called ticket by a receptionist, preserving timestamps and history', async () => {
    const room2 = await createRoom('Room 2');
    const ticket = await addWalkIn('Luna');
    await callNext(recep.cookie, 1);
    const before = await getDetail(ticket.id);
    expect(before.ticket).toMatchObject({ status: 'called', roomId: 1, roomName: 'Room 1' });
    const calledAt = before.ticket.calledAt as string;

    const res = await transfer(ticket.id, recep.cookie, { roomId: room2 });
    expect(res.statusCode).toBe(200);
    expect(res.json().ticket).toMatchObject({
      id: ticket.id,
      status: 'called',
      roomId: room2,
      roomName: 'Room 2',
      calledAt,
    });

    const row = db
      .prepare('SELECT status, room_id, called_at, service_started_at FROM tickets WHERE id = ?')
      .get(ticket.id) as {
      status: string;
      room_id: number;
      called_at: string;
      service_started_at: string | null;
    };
    expect(row).toEqual({
      status: 'called',
      room_id: room2,
      called_at: calledAt,
      service_started_at: null,
    });

    const after = await getDetail(ticket.id);
    expect(after.events.map((e: { action: string }) => e.action)).toEqual([
      'created',
      'called',
      'transferred',
    ]);
    expect(after.events[1]).toMatchObject({ action: 'called', roomName: 'Room 1' });
    expect(after.events[2]).toMatchObject({
      action: 'transferred',
      fromStatus: 'called',
      toStatus: 'called',
      roomName: 'Room 2',
      actorName: recep.displayName,
      note: null,
    });

    const audit = db
      .prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'ticket_transferred'")
      .get() as { n: number };
    expect(audit.n).toBe(1);

    const queue = await getQueue();
    const rooms = queue.rooms as Array<{ id: number; activeTickets: Array<{ id: number }> }>;
    expect(rooms.find((r) => r.id === 1)?.activeTickets).toEqual([]);
    expect(rooms.find((r) => r.id === room2)?.activeTickets).toMatchObject([
      { id: ticket.id, number: 'C01', petName: 'Luna', status: 'called' },
    ]);
  });

  it('allows in-service transfers only for clinical and admin roles', async () => {
    const room2 = await createRoom('Room 2');
    const ticket = await addWalkIn('Luna');
    await callNext(recep.cookie, 1);
    expect((await postAction(ticket.id, 'start', clin.cookie)).statusCode).toBe(200);
    const startedAt = (
      db.prepare('SELECT service_started_at FROM tickets WHERE id = ?').get(ticket.id) as {
        service_started_at: string;
      }
    ).service_started_at;

    const forbidden = await transfer(ticket.id, recep.cookie, { roomId: room2 });
    expect(forbidden.statusCode).toBe(403);
    expect(forbidden.json().error.code).toBe('FORBIDDEN');

    const byClinical = await transfer(ticket.id, clin.cookie, { roomId: room2 });
    expect(byClinical.statusCode).toBe(200);
    expect(byClinical.json().ticket).toMatchObject({
      status: 'in_service',
      roomId: room2,
      roomName: 'Room 2',
    });
    const unchanged = db
      .prepare('SELECT service_started_at FROM tickets WHERE id = ?')
      .get(ticket.id) as { service_started_at: string };
    expect(unchanged.service_started_at).toBe(startedAt);
    const detail = await getDetail(ticket.id);
    expect(detail.events.at(-1)).toMatchObject({
      action: 'transferred',
      fromStatus: 'in_service',
      toStatus: 'in_service',
      roomName: 'Room 2',
    });

    const byAdmin = await transfer(ticket.id, admin.cookie, { roomId: 1 });
    expect(byAdmin.statusCode).toBe(200);
    expect(byAdmin.json().ticket.roomName).toBe('Room 1');
  });

  it('warns on an occupied transfer target unless confirmed, excluding the ticket itself', async () => {
    const room2 = await createRoom('Room 2');
    const luna = await addWalkIn('Luna');
    const milo = await addWalkIn('Milo');
    await callNext(recep.cookie, 1);
    await callNext(recep.cookie, room2);

    const blocked = await transfer(luna.id, recep.cookie, { roomId: room2 });
    expect(blocked.statusCode).toBe(409);
    const err = blocked.json().error;
    expect(err.code).toBe('ROOM_OCCUPIED');
    expect(err.details).toEqual({
      room: { id: room2, name: 'Room 2' },
      activeTickets: [{ id: milo.id, number: 'C02', petName: 'Milo', status: 'called' }],
    });

    const confirmed = await transfer(luna.id, recep.cookie, {
      roomId: room2,
      confirmOccupied: true,
    });
    expect(confirmed.statusCode).toBe(200);
    expect(confirmed.json().ticket.roomName).toBe('Room 2');

    const queue = await getQueue();
    const target = (queue.rooms as Array<{ id: number; activeTickets: Array<{ id: number }> }>).find(
      (r) => r.id === room2,
    )!;
    expect(target.activeTickets.map((t) => t.id).sort((a, b) => a - b)).toEqual(
      [luna.id, milo.id].sort((a, b) => a - b),
    );

    const lunaDetail = await getDetail(luna.id);
    expect(lunaDetail.events.at(-1)).toMatchObject({
      action: 'transferred',
      roomName: 'Room 2',
      note: 'confirmed occupied room',
    });

    // An in-service occupant also blocks without confirmation.
    await postAction(milo.id, 'start', clin.cookie);
    const coco = await addWalkIn('Coco');
    await callNext(recep.cookie, 1);
    const blockedByService = await transfer(coco.id, recep.cookie, { roomId: room2 });
    expect(blockedByService.statusCode).toBe(409);
    const active = blockedByService.json().error.details.activeTickets as Array<{
      id: number;
      status: string;
    }>;
    expect(active.map((t) => t.id).sort((a, b) => a - b)).toEqual(
      [luna.id, milo.id].sort((a, b) => a - b),
    );
    expect(active.find((t) => t.id === milo.id)?.status).toBe('in_service');
  });

  it('rejects inactive, same, unknown rooms and invalid ticket states', async () => {
    const room2 = await createRoom('Room 2');
    const room3 = await createRoom('Room 3');
    await setRoomActive(room3, false);
    const luna = await addWalkIn('Luna');
    await callNext(recep.cookie, 1);

    const inactive = await transfer(luna.id, recep.cookie, { roomId: room3 });
    expect(inactive.statusCode).toBe(400);
    expect(inactive.json().error.details[0].field).toBe('roomId');

    const same = await transfer(luna.id, recep.cookie, { roomId: 1 });
    expect(same.statusCode).toBe(400);
    expect(same.json().error.details[0].field).toBe('roomId');

    const unknown = await transfer(luna.id, recep.cookie, { roomId: 999 });
    expect(unknown.statusCode).toBe(400);

    const badConfirm = await transfer(luna.id, recep.cookie, {
      roomId: room2,
      confirmOccupied: 'yes',
    });
    expect(badConfirm.statusCode).toBe(400);
    expect(badConfirm.json().error.details[0].field).toBe('confirmOccupied');

    const anon = await app.inject({
      method: 'POST',
      url: `/api/tickets/${luna.id}/transfer`,
      payload: { roomId: room2 },
    });
    expect(anon.statusCode).toBe(401);

    const missing = await transfer(9999, recep.cookie, { roomId: room2 });
    expect(missing.statusCode).toBe(404);

    const waiting = await addWalkIn('Milo');
    const waitingTransfer = await transfer(waiting.id, recep.cookie, { roomId: room2 });
    expect(waitingTransfer.statusCode).toBe(409);
    expect(waitingTransfer.json().error.code).toBe('INVALID_TRANSITION');

    await postAction(luna.id, 'start', clin.cookie);
    await postAction(luna.id, 'complete', clin.cookie);
    const completedTransfer = await transfer(luna.id, clin.cookie, { roomId: room2 });
    expect(completedTransfer.statusCode).toBe(409);
    expect(completedTransfer.json().error.code).toBe('INVALID_TRANSITION');
  });

  it('keeps deactivated room references and event history after deactivation', async () => {
    const room2 = await createRoom('Room 2');
    const ticket = await addWalkIn('Luna');
    await callNext(recep.cookie, 1);
    await transfer(ticket.id, recep.cookie, { roomId: room2 });
    await postAction(ticket.id, 'start', clin.cookie);
    await postAction(ticket.id, 'complete', clin.cookie);

    await setRoomActive(room2, false);

    const detail = await getDetail(ticket.id);
    expect(detail.ticket).toMatchObject({ status: 'completed', roomName: 'Room 2' });
    expect(detail.events[1]).toMatchObject({ action: 'called', roomName: 'Room 1' });
    expect(
      detail.events.find((e: { action: string }) => e.action === 'transferred'),
    ).toMatchObject({ roomName: 'Room 2' });

    const roomsRes = await app.inject({
      method: 'GET',
      url: '/api/admin/rooms',
      headers: { cookie: admin.cookie },
    });
    const adminRooms = roomsRes.json().rooms as Array<{ id: number; active: boolean }>;
    expect(adminRooms.find((r) => r.id === room2)?.active).toBe(false);

    const queue = await getQueue();
    const snapshotRooms = queue.rooms as Array<{
      id: number;
      active: boolean;
      activeTickets: unknown[];
    }>;
    expect(snapshotRooms.find((r) => r.id === room2)).toMatchObject({
      active: false,
      activeTickets: [],
    });

    const waiting = await addWalkIn('Milo');
    expect(waiting.id).toBeGreaterThan(0);
    const blockedCall = await callNext(recep.cookie, room2);
    expect(blockedCall.statusCode).toBe(400);
    expect(blockedCall.json().error.details[0].field).toBe('roomId');
  });
});
