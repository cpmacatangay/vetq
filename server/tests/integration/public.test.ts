import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.ts';
import type { Db } from '../../src/db.ts';
import { createSession, createUser } from '../../src/services/auth.ts';
import { makeConfig, makeDb } from '../helpers.ts';

let app: FastifyInstance;
let db: Db;
let cookie: string;

beforeEach(async () => {
  db = makeDb('UTC');
  app = buildApp({ db, config: makeConfig({ clinicTz: 'UTC' }), staticDir: null });
  await app.ready();
  const user = createUser(db, {
    username: 'admin',
    displayName: 'Admin User',
    role: 'admin',
    password: 'password123',
  });
  cookie = `vetq_session=${createSession(db, user.id).token}`;
});

afterEach(async () => {
  await app.close();
  db.close();
});

async function createWaiting(petName: string) {
  const res = await app.inject({
    method: 'POST',
    url: '/api/kiosk/tickets',
    payload: {
      requestId: crypto.randomUUID(),
      visitReasonId: 1,
      petName,
      ownerName: 'Owner Secret',
    },
  });
  expect(res.statusCode).toBe(201);
  return res.json().ticket as { number: number };
}

async function staffPost(url: string, payload: unknown = {}) {
  return app.inject({ method: 'POST', url, headers: { cookie }, payload: payload as never });
}

async function getBoard() {
  const res = await app.inject({ method: 'GET', url: '/api/public/board' });
  expect(res.statusCode).toBe(200);
  return res.json();
}

describe('GET /api/public/board', () => {
  it('starts empty and lists up to 5 waiting tickets with public fields only', async () => {
    const empty = await getBoard();
    expect(empty).toEqual({
      revision: expect.any(Number),
      announcementsEnabled: true,
      called: [],
      next: [],
      updatedAt: expect.any(String),
    });

    for (let i = 1; i <= 6; i += 1) await createWaiting(`Pet${i}`);
    const board = await getBoard();
    expect(Object.keys(board).sort()).toEqual([
      'announcementsEnabled',
      'called',
      'next',
      'revision',
      'updatedAt',
    ]);
    expect(board.next).toEqual([
      { number: 'C01', petName: 'Pet1' },
      { number: 'C02', petName: 'Pet2' },
      { number: 'C03', petName: 'Pet3' },
      { number: 'C04', petName: 'Pet4' },
      { number: 'C05', petName: 'Pet5' },
    ]);
    for (const item of board.next) {
      expect(Object.keys(item).sort()).toEqual(['number', 'petName']);
    }
    const raw = JSON.stringify(board);
    expect(raw).not.toContain('Owner Secret');
    expect(raw).not.toContain('Consultation');
    expect(raw).not.toContain('ownerName');
    expect(raw).not.toContain('visitReason');
    expect(raw).not.toContain('"id"');
  });

  it('shows up to 5 most recent called tickets, newest first, and moves a recalled ticket to the top', async () => {
    for (let i = 1; i <= 6; i += 1) await createWaiting(`Pet${i}`);
    for (let i = 0; i < 6; i += 1) {
      const res = await staffPost(
        '/api/queue/call-next',
        i === 0 ? { roomId: 1 } : { roomId: 1, confirmOccupied: true },
      );
      expect(res.statusCode).toBe(200);
    }
    db.prepare(
      "UPDATE tickets SET called_at = '2026-01-01T00:00:0' || number || '.000Z' WHERE status = 'called'",
    ).run();

    let board = await getBoard();
    expect(board.called.map((t: { number: string }) => t.number)).toEqual(['C06', 'C05', 'C04', 'C03', 'C02']);
    expect(Object.keys(board.called[0]).sort()).toEqual([
      'calledAt',
      'number',
      'petName',
      'roomName',
    ]);
    expect(board.called[0]).toMatchObject({
      number: 'C06',
      petName: 'Pet6',
      roomName: 'Room 1',
    });
    expect(JSON.stringify(board)).not.toContain('Owner Secret');

    const row = db.prepare('SELECT id FROM tickets WHERE number = 2').get() as { id: number };
    const recalled = await staffPost(`/api/tickets/${row.id}/recall`);
    expect(recalled.statusCode).toBe(200);

    board = await getBoard();
    expect(board.called.map((t: { number: string }) => t.number)).toEqual(['C02', 'C06', 'C05', 'C04', 'C03']);
    expect(new Date(board.called[0].calledAt).getTime()).toBeGreaterThan(
      new Date('2026-01-01T00:00:06.000Z').getTime(),
    );
  });

  it('keeps in-service tickets on the board until they are completed', async () => {
    await createWaiting('Luna');
    await createWaiting('Milo');
    await staffPost('/api/queue/call-next', { roomId: 1 });
    const row = db.prepare('SELECT id FROM tickets WHERE number = 1').get() as { id: number };
    await staffPost(`/api/tickets/${row.id}/start`);

    let board = await getBoard();
    expect(board.called.map((t: { number: string }) => t.number)).toEqual(['C01']);

    await staffPost(`/api/tickets/${row.id}/complete`);
    board = await getBoard();
    expect(board.called).toEqual([]);
    expect(board.next.map((t: { number: string }) => t.number)).toEqual(['C02']);
  });

  it('shows only current-day called and in-service tickets on the board', async () => {
    await createWaiting('Luna');
    const called = await staffPost('/api/queue/call-next', { roomId: 1 });
    expect(called.statusCode).toBe(200);
    const yesterday = new Date();
    yesterday.setUTCDate(yesterday.getUTCDate() - 1);
    const oldDay = yesterday.toISOString().slice(0, 10);
    db.prepare(
      `INSERT INTO tickets
         (day, number, code, type, priority, visit_reason, pet_name, owner_name, status, room_id,
          arrival_seq, created_at, called_at, service_started_at, updated_at)
       VALUES (?, 9, 'C09', 'walk_in', 'standard', 'Consultation', 'OldPet', 'OldOwner', 'in_service', 1,
               999, ?, ?, ?, ?)`,
    ).run(
      oldDay,
      `${oldDay}T08:00:00.000Z`,
      `${oldDay}T08:05:00.000Z`,
      `${oldDay}T08:10:00.000Z`,
      `${oldDay}T08:10:00.000Z`,
    );

    const board = await getBoard();
    expect(board.called.map((t: { petName: string }) => t.petName)).toEqual(['Luna']);
  });

  it('reflects the announcements_enabled clinic setting and bumps revision on changes', async () => {
    const before = await getBoard();
    await createWaiting('Luna');
    const after = await getBoard();
    expect(after.revision).toBeGreaterThan(before.revision);

    db.prepare("UPDATE clinic_settings SET value = 'false' WHERE key = 'announcements_enabled'").run();
    const disabled = await getBoard();
    expect(disabled.announcementsEnabled).toBe(false);

    db.prepare("UPDATE clinic_settings SET value = 'true' WHERE key = 'announcements_enabled'").run();
    const enabled = await getBoard();
    expect(enabled.announcementsEnabled).toBe(true);
  });
});
