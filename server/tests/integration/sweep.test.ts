import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../../src/app.ts';
import type { Db } from '../../src/db.ts';
import { createSession, createUser } from '../../src/services/auth.ts';
import { getRevision } from '../../src/services/revision.ts';
import { runSweep } from '../../src/services/sweep.ts';
import { makeConfig, makeDb } from '../helpers.ts';

let app: FastifyInstance;
let db: Db;
let adminCookie: string;
let arrival = 0;

beforeEach(async () => {
  arrival = 0;
  db = makeDb('UTC');
  app = buildApp({ db, config: makeConfig({ clinicTz: 'UTC' }), staticDir: null });
  await app.ready();
  const admin = createUser(db, {
    username: 'admin',
    displayName: 'Admin User',
    role: 'admin',
    password: 'password123',
  });
  adminCookie = `vetq_session=${createSession(db, admin.id).token}`;
});

afterEach(async () => {
  await app.close();
  db.close();
});

function dayString(offsetDays: number): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + offsetDays);
  return date.toISOString().slice(0, 10);
}

function insertTicket(day: string, number: number, status: string, archivedAt?: string | null, roomId?: number | null) {
  arrival += 1;
  const res = db
    .prepare(
      `INSERT INTO tickets
         (day, number, code, type, priority, visit_reason, pet_name, owner_name, status, room_id,
          arrival_seq, created_at, updated_at, archived_at)
       VALUES (?, ?, ?, 'walk_in', 'standard', 'Consultation', ?, 'Owner', ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      day,
      number,
      `C${String(number).padStart(2, '0')}`,
      `Pet${number}`,
      status,
      roomId ?? null,
      arrival,
      `${day}T08:00:00.000Z`,
      `${day}T08:00:00.000Z`,
      archivedAt ?? null,
    );
  return Number(res.lastInsertRowid);
}

describe('runSweep', () => {
  it('archives unfinished tickets from previous clinic days only, with events, audit, and a revision bump', async () => {
    const today = dayString(0);
    const yesterday = dayString(-1);
    const older = dayString(-10);
    const oldArchivedAt = `${older}T00:00:00.000Z`;
    const unfinished = ['waiting', 'called', 'in_service', 'on_hold'];
    const resolved = ['completed', 'skipped', 'no_show', 'cancelled'];
    const yesterdayIds: Record<string, number> = {};
    [...unfinished, ...resolved].forEach((status, index) => {
      yesterdayIds[status] = insertTicket(yesterday, index + 1, status);
    });
    const oldArchived = insertTicket(older, 1, 'called', oldArchivedAt);
    const todayTicket = insertTicket(today, 1, 'waiting');

    const listener = vi.fn();
    app.hub.subscribe(listener);
    const revisionBefore = getRevision(db);
    const now = new Date();
    const nowIso = now.toISOString();

    const result = runSweep(db, { now, clinicTz: 'UTC', hub: app.hub });
    expect(result).toEqual({ archived: 4, requestsPruned: 0 });

    for (const status of unfinished) {
      const row = db
        .prepare('SELECT archived_at FROM tickets WHERE id = ?')
        .get(yesterdayIds[status]) as { archived_at: string | null };
      expect(row.archived_at, status).toBe(nowIso);
    }
    for (const status of resolved) {
      const row = db
        .prepare('SELECT archived_at FROM tickets WHERE id = ?')
        .get(yesterdayIds[status]) as { archived_at: string | null };
      expect(row.archived_at, status).toBeNull();
    }
    expect(
      (
        db.prepare('SELECT archived_at FROM tickets WHERE id = ?').get(oldArchived) as {
          archived_at: string;
        }
      ).archived_at,
    ).toBe(oldArchivedAt);
    expect(
      (
        db.prepare('SELECT archived_at FROM tickets WHERE id = ?').get(todayTicket) as {
          archived_at: string | null;
        }
      ).archived_at,
    ).toBeNull();

    const events = db
      .prepare("SELECT ticket_id, action, from_status, to_status FROM ticket_events WHERE action = 'archived' ORDER BY ticket_id ASC")
      .all() as Array<{ ticket_id: number; action: string; from_status: string; to_status: string }>;
    expect(events).toHaveLength(4);
    expect(events.map((e) => e.ticket_id).sort((a, b) => a - b)).toEqual(
      unfinished.map((s) => yesterdayIds[s]!).sort((a, b) => a - b),
    );
    for (const event of events) {
      expect(event.from_status).toBe(event.to_status);
    }

    const audit = db
      .prepare("SELECT entity_type, details FROM audit_log WHERE action = 'tickets_archived'")
      .all() as Array<{ entity_type: string; details: string | null }>;
    expect(audit).toHaveLength(1);
    expect(JSON.parse(audit[0]!.details ?? '{}')).toMatchObject({ archived: 4, day: today });

    expect(getRevision(db)).toBe(revisionBefore + 1);
    expect(listener).toHaveBeenCalledWith(revisionBefore + 1);

    const queueRes = await app.inject({
      method: 'GET',
      url: '/api/queue',
      headers: { cookie: adminCookie },
    });
    expect(queueRes.json().waitingCount).toBe(1);
    expect(queueRes.json().waiting[0].id).toBe(todayTicket);
    const historyRes = await app.inject({
      method: 'GET',
      url: `/api/tickets?day=${yesterday}`,
      headers: { cookie: adminCookie },
    });
    expect(historyRes.json().tickets).toHaveLength(8);
    const reportRes = await app.inject({
      method: 'GET',
      url: `/api/reports/daily?date=${yesterday}`,
      headers: { cookie: adminCookie },
    });
    expect(reportRes.json()).toMatchObject({ issued: 8, unfinished: 4, completed: 1 });

    const second = runSweep(db, { now, clinicTz: 'UTC', hub: app.hub });
    expect(second.archived).toBe(0);
    expect(getRevision(db)).toBe(revisionBefore + 1);
    expect(listener).toHaveBeenCalledTimes(1);
    const auditCount = db
      .prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'tickets_archived'")
      .get() as { n: number };
    expect(auditCount.n).toBe(1);
  });

  it('keeps previous-day unfinished tickets out of the active queue and call-next before the sweep runs', async () => {
    const today = dayString(0);
    const yesterday = dayString(-1);
    const oldWaiting = insertTicket(yesterday, 1, 'waiting');
    const oldCalled = insertTicket(yesterday, 2, 'called', null, 1);
    const oldInService = insertTicket(yesterday, 3, 'in_service', null, 1);
    const firstToday = insertTicket(today, 1, 'waiting');
    insertTicket(today, 2, 'waiting');

    const queueRes = await app.inject({
      method: 'GET',
      url: '/api/queue',
      headers: { cookie: adminCookie },
    });
    const snapshot = queueRes.json();
    expect(snapshot.waiting.map((t: { id: number }) => t.id)).toEqual([firstToday, expect.any(Number)]);
    expect(snapshot.waiting.every((t: { day: string }) => t.day === today)).toBe(true);
    expect(snapshot.rooms[0].activeTickets).toEqual([]);

    const callNextRes = await app.inject({
      method: 'POST',
      url: '/api/queue/call-next',
      headers: { cookie: adminCookie },
      payload: { roomId: 1 },
    });
    expect(callNextRes.statusCode).toBe(200);
    expect(callNextRes.json().ticket.id).toBe(firstToday);
    expect(callNextRes.json().ticket.number).toBe('C01');

    const board = (await app.inject({ method: 'GET', url: '/api/public/board' })).json();
    expect(board.next).toEqual([{ number: 'C02', petName: 'Pet2' }]);
    expect(board.called.map((t: { number: string }) => t.number)).toEqual(['C01']);
    expect(oldWaiting).toBeGreaterThan(0);
    expect(oldCalled).toBeGreaterThan(0);
    expect(oldInService).toBeGreaterThan(0);
  });

  it('prunes kiosk request keys older than 24 hours and keeps newer ones', () => {
    const ticketA = insertTicket('2026-12-30', 1, 'waiting');
    const ticketB = insertTicket('2026-12-30', 2, 'waiting');
    const ticketC = insertTicket('2026-12-30', 3, 'waiting');
    db.prepare(
      "INSERT INTO kiosk_requests (request_id, ticket_id, created_at) VALUES ('old', ?, '2026-12-29T08:00:00.000Z')",
    ).run(ticketA);
    db.prepare(
      "INSERT INTO kiosk_requests (request_id, ticket_id, created_at) VALUES ('boundary', ?, '2026-12-29T09:00:00.000Z')",
    ).run(ticketB);
    db.prepare(
      "INSERT INTO kiosk_requests (request_id, ticket_id, created_at) VALUES ('recent', ?, '2026-12-29T10:00:00.000Z')",
    ).run(ticketC);

    const result = runSweep(db, {
      now: new Date('2026-12-30T09:00:00.000Z'),
      clinicTz: 'UTC',
    });
    expect(result).toEqual({ archived: 0, requestsPruned: 1 });
    const remaining = db
      .prepare('SELECT request_id FROM kiosk_requests ORDER BY request_id ASC')
      .all() as Array<{ request_id: string }>;
    expect(remaining.map((r) => r.request_id)).toEqual(['boundary', 'recent']);
  });
});
