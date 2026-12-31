import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.ts';
import type { Db } from '../../src/db.ts';
import { createSession, createUser } from '../../src/services/auth.ts';
import { inTransaction } from '../../src/db.ts';
import { makeConfig, makeDb } from '../helpers.ts';

let app: FastifyInstance;
let db: Db;
let admin: string;
let clin: string;
let arrivalCounter = 0;

beforeEach(async () => {
  arrivalCounter = 0;
  db = makeDb('UTC');
  db.prepare(
    "INSERT INTO rooms (name, active, sort_order, created_at) VALUES ('Room 2', 1, 2, '2026-01-01T00:00:00.000Z')",
  ).run();
  app = buildApp({ db, config: makeConfig({ clinicTz: 'UTC' }), staticDir: null });
  await app.ready();
  const mk = (role: 'admin' | 'clinical', username: string) => {
    const user = createUser(db, {
      username,
      displayName: `${role} user`,
      role,
      password: 'password123',
    });
    return `vetq_session=${createSession(db, user.id).token}`;
  };
  admin = mk('admin', 'admin');
  clin = mk('clinical', 'clin');
});

afterEach(async () => {
  await app.close();
  db.close();
});

interface SeedTicket {
  day: string;
  number: number;
  status: string;
  roomId?: number | null;
  petName?: string;
  ownerName?: string;
  visitReason?: string;
  createdAt: string;
  calledAt?: string | null;
  serviceStartedAt?: string | null;
  completedAt?: string | null;
  archivedAt?: string | null;
}

function insertTicket(t: SeedTicket): number {
  arrivalCounter += 1;
  const code = `${(t.visitReason ?? 'Consultation') === 'Check-up' ? 'K' : 'C'}${String(t.number).padStart(2, '0')}`;
  const result = db
    .prepare(
      `INSERT INTO tickets
         (day, number, code, type, priority, visit_reason, pet_name, owner_name, status, room_id,
          arrival_seq, created_at, called_at, service_started_at, completed_at, updated_at, archived_at)
       VALUES (?, ?, ?, 'walk_in', 'standard', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      t.day,
      t.number,
      code,
      t.visitReason ?? 'Consultation',
      t.petName ?? `Pet${t.number}`,
      t.ownerName ?? 'Owner',
      t.status,
      t.roomId ?? null,
      arrivalCounter,
      t.createdAt,
      t.calledAt ?? null,
      t.serviceStartedAt ?? null,
      t.completedAt ?? null,
      t.createdAt,
      t.archivedAt ?? null,
    );
  return Number(result.lastInsertRowid);
}

function addCalledEvent(ticketId: number, at: string): void {
  db.prepare(
    `INSERT INTO ticket_events (ticket_id, action, from_status, to_status, room_id, actor_user_id, note, created_at)
     VALUES (?, 'called', 'waiting', 'called', NULL, NULL, NULL, ?)`,
  ).run(ticketId, at);
}

async function getJson(cookie: string, url: string) {
  return app.inject({ method: 'GET', url, headers: { cookie } });
}

describe('GET /api/reports/daily', () => {
  it('counts statuses including unfinished and archived tickets and computes averages, rooms, and hours', async () => {
    const t1 = insertTicket({
      day: '2026-03-10',
      number: 1,
      status: 'completed',
      roomId: 1,
      createdAt: '2026-03-10T08:10:00.000Z',
      calledAt: '2026-03-10T08:20:00.000Z',
      serviceStartedAt: '2026-03-10T08:25:00.000Z',
      completedAt: '2026-03-10T08:40:00.000Z',
    });
    addCalledEvent(t1, '2026-03-10T08:20:00.000Z');
    const t2 = insertTicket({
      day: '2026-03-10',
      number: 2,
      status: 'completed',
      roomId: 1,
      createdAt: '2026-03-10T09:00:00.000Z',
      calledAt: '2026-03-10T09:30:00.000Z',
      serviceStartedAt: '2026-03-10T09:35:00.000Z',
      completedAt: '2026-03-10T09:45:00.000Z',
    });
    addCalledEvent(t2, '2026-03-10T09:30:00.000Z');
    const t3 = insertTicket({
      day: '2026-03-10',
      number: 3,
      status: 'skipped',
      createdAt: '2026-03-10T09:10:00.000Z',
      calledAt: '2026-03-10T09:20:00.000Z',
    });
    addCalledEvent(t3, '2026-03-10T09:20:00.000Z');
    const t4 = insertTicket({
      day: '2026-03-10',
      number: 4,
      status: 'no_show',
      createdAt: '2026-03-10T09:05:00.000Z',
      calledAt: '2026-03-10T09:10:00.000Z',
    });
    addCalledEvent(t4, '2026-03-10T09:10:00.000Z');
    insertTicket({ day: '2026-03-10', number: 5, status: 'cancelled', createdAt: '2026-03-10T10:00:00.000Z' });
    insertTicket({ day: '2026-03-10', number: 6, status: 'waiting', createdAt: '2026-03-10T11:00:00.000Z' });
    const t7 = insertTicket({
      day: '2026-03-10',
      number: 7,
      status: 'called',
      roomId: 2,
      createdAt: '2026-03-10T11:10:00.000Z',
      calledAt: '2026-03-10T11:20:00.000Z',
    });
    addCalledEvent(t7, '2026-03-10T11:20:00.000Z');
    const t8 = insertTicket({
      day: '2026-03-10',
      number: 8,
      status: 'in_service',
      roomId: 2,
      createdAt: '2026-03-10T11:30:00.000Z',
      calledAt: '2026-03-10T11:40:00.000Z',
      serviceStartedAt: '2026-03-10T11:45:00.000Z',
    });
    addCalledEvent(t8, '2026-03-10T11:40:00.000Z');
    insertTicket({
      day: '2026-03-10',
      number: 9,
      status: 'on_hold',
      createdAt: '2026-03-10T11:50:00.000Z',
      archivedAt: '2026-03-11T00:00:00.000Z',
    });
    const t10 = insertTicket({
      day: '2026-03-10',
      number: 10,
      status: 'completed',
      roomId: 2,
      createdAt: '2026-03-10T12:00:00.000Z',
      calledAt: '2026-03-10T12:05:00.000Z',
      serviceStartedAt: '2026-03-10T12:10:00.000Z',
      completedAt: '2026-03-10T12:20:00.000Z',
    });
    addCalledEvent(t10, '2026-03-10T12:05:00.000Z');

    const res = await getJson(admin, '/api/reports/daily?date=2026-03-10');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      date: '2026-03-10',
      issued: 10,
      completed: 3,
      skipped: 1,
      noShow: 1,
      cancelled: 1,
      unfinished: 4,
      avgWaitMinutes: 11.4,
      avgServiceMinutes: 11.7,
      byRoom: [
        { roomId: 1, roomName: 'Room 1', completed: 2, avgServiceMinutes: 12.5 },
        { roomId: 2, roomName: 'Room 2', completed: 1, avgServiceMinutes: 10 },
      ],
      byHour: [
        { hour: 8, issued: 1, completed: 1 },
        { hour: 9, issued: 3, completed: 1 },
        { hour: 10, issued: 1, completed: 0 },
        { hour: 11, issued: 4, completed: 0 },
        { hour: 12, issued: 1, completed: 1 },
      ],
    });

    const today = new Date().toISOString().slice(0, 10);
    const empty = await getJson(clin, '/api/reports/daily');
    expect(empty.statusCode).toBe(200);
    expect(empty.json()).toMatchObject({
      date: today,
      issued: 0,
      completed: 0,
      skipped: 0,
      noShow: 0,
      cancelled: 0,
      unfinished: 0,
      avgWaitMinutes: 0,
      avgServiceMinutes: 0,
      byRoom: [],
      byHour: [],
    });

    const bad = await getJson(admin, '/api/reports/daily?date=2026-02-30');
    expect(bad.statusCode).toBe(400);
    expect(bad.json().error.code).toBe('VALIDATION_ERROR');
    const anon = await app.inject({ method: 'GET', url: '/api/reports/daily' });
    expect(anon.statusCode).toBe(401);
  });
});

describe('GET /api/reports/summary', () => {
  it('aggregates an inclusive date range and validates ranges', async () => {
    const a = insertTicket({
      day: '2026-03-09',
      number: 1,
      status: 'completed',
      roomId: 1,
      createdAt: '2026-03-09T08:00:00.000Z',
      calledAt: '2026-03-09T08:10:00.000Z',
      serviceStartedAt: '2026-03-09T08:15:00.000Z',
      completedAt: '2026-03-09T08:25:00.000Z',
    });
    addCalledEvent(a, '2026-03-09T08:10:00.000Z');
    insertTicket({ day: '2026-03-10', number: 1, status: 'waiting', createdAt: '2026-03-10T08:00:00.000Z' });
    const c = insertTicket({
      day: '2026-03-11',
      number: 1,
      status: 'completed',
      roomId: 1,
      createdAt: '2026-03-11T08:00:00.000Z',
      calledAt: '2026-03-11T08:20:00.000Z',
      serviceStartedAt: '2026-03-11T08:30:00.000Z',
      completedAt: '2026-03-11T08:50:00.000Z',
    });
    addCalledEvent(c, '2026-03-11T08:20:00.000Z');
    insertTicket({
      day: '2026-03-12',
      number: 1,
      status: 'completed',
      roomId: 1,
      createdAt: '2026-03-12T08:00:00.000Z',
      serviceStartedAt: '2026-03-12T08:05:00.000Z',
      completedAt: '2026-03-12T08:15:00.000Z',
    });

    const res = await getJson(clin, '/api/reports/summary?from=2026-03-09&to=2026-03-11');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      totals: {
        issued: 3,
        completed: 2,
        skipped: 0,
        noShow: 0,
        cancelled: 0,
        unfinished: 1,
        avgWaitMinutes: 15,
        avgServiceMinutes: 15,
      },
      days: [
        {
          date: '2026-03-09',
          issued: 1,
          completed: 1,
          skipped: 0,
          noShow: 0,
          cancelled: 0,
          unfinished: 0,
          avgWaitMinutes: 10,
          avgServiceMinutes: 10,
        },
        {
          date: '2026-03-10',
          issued: 1,
          completed: 0,
          skipped: 0,
          noShow: 0,
          cancelled: 0,
          unfinished: 1,
          avgWaitMinutes: 0,
          avgServiceMinutes: 0,
        },
        {
          date: '2026-03-11',
          issued: 1,
          completed: 1,
          skipped: 0,
          noShow: 0,
          cancelled: 0,
          unfinished: 0,
          avgWaitMinutes: 20,
          avgServiceMinutes: 20,
        },
      ],
    });

    const single = await getJson(admin, '/api/reports/summary?from=2026-03-10&to=2026-03-10');
    expect(single.json().days).toHaveLength(1);
    expect(single.json().totals.issued).toBe(1);

    const reversed = await getJson(admin, '/api/reports/summary?from=2026-03-12&to=2026-03-09');
    expect(reversed.statusCode).toBe(400);
    expect(reversed.json().error.details[0].field).toBe('from');
    const badFrom = await getJson(admin, '/api/reports/summary?from=nope&to=2026-03-10');
    expect(badFrom.statusCode).toBe(400);
    expect(badFrom.json().error.details[0].field).toBe('from');
  });
});

describe('GET /api/reports/export.csv', () => {
  it('streams a BOM-prefixed CSV with the documented columns, quoting, and inclusive range', async () => {
    const t1 = insertTicket({
      day: '2026-03-10',
      number: 1,
      status: 'completed',
      roomId: 1,
      petName: 'Luna, Jr.',
      ownerName: 'Maria "M" Santos',
      visitReason: 'Check-up',
      createdAt: '2026-03-10T08:00:00.000Z',
      calledAt: '2026-03-10T08:10:00.000Z',
      serviceStartedAt: '2026-03-10T08:15:00.000Z',
      completedAt: '2026-03-10T08:25:00.000Z',
    });
    addCalledEvent(t1, '2026-03-10T08:10:00.000Z');
    insertTicket({
      day: '2026-03-10',
      number: 2,
      status: 'waiting',
      petName: 'Milo',
      ownerName: 'Ana',
      createdAt: '2026-03-10T09:00:00.000Z',
      archivedAt: '2026-03-11T00:00:00.000Z',
    });
    const t3 = insertTicket({
      day: '2026-03-11',
      number: 1,
      status: 'skipped',
      roomId: 1,
      petName: 'Coco',
      ownerName: 'Ben',
      createdAt: '2026-03-11T10:00:00.000Z',
      calledAt: '2026-03-11T10:05:00.000Z',
    });
    addCalledEvent(t3, '2026-03-11T10:05:00.000Z');
    insertTicket({
      day: '2026-03-12',
      number: 1,
      status: 'waiting',
      petName: 'Outside',
      ownerName: 'Range',
      createdAt: '2026-03-12T10:00:00.000Z',
    });

    const res = await getJson(admin, '/api/reports/export.csv?from=2026-03-10&to=2026-03-11');
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('text/csv');
    expect(res.headers['content-type']).toContain('charset=utf-8');
    expect(res.headers['content-disposition']).toContain('vetq-tickets-2026-03-10-2026-03-11.csv');
    expect(res.body.charCodeAt(0)).toBe(0xfeff);
    const lines = res.body.slice(1).split('\n').filter((line) => line.length > 0);
    expect(lines[0]).toBe(
      'day,number,type,priority,visitReason,petName,ownerName,status,roomName,createdAt,calledAt,serviceStartedAt,completedAt,waitMinutes,serviceMinutes',
    );
    expect(lines).toHaveLength(4);
    expect(lines[1]).toBe(
      '2026-03-10,K01,walk_in,standard,Check-up,"Luna, Jr.","Maria ""M"" Santos",completed,Room 1,2026-03-10T08:00:00.000Z,2026-03-10T08:10:00.000Z,2026-03-10T08:15:00.000Z,2026-03-10T08:25:00.000Z,10,10',
    );
    expect(lines[2]).toBe(
      '2026-03-10,C02,walk_in,standard,Consultation,Milo,Ana,waiting,,2026-03-10T09:00:00.000Z,,,,,',
    );
    expect(lines[3]).toContain('2026-03-11,C01,walk_in,standard,Consultation,Coco,Ben,skipped,Room 1,');
    expect(lines[3]).toContain(',5,');
    expect(res.body).not.toContain('Outside');

    const bad = await getJson(admin, '/api/reports/export.csv?from=bad&to=2026-03-11');
    expect(bad.statusCode).toBe(400);
    const anon = await app.inject({ method: 'GET', url: '/api/reports/export.csv' });
    expect(anon.statusCode).toBe(401);
  });
});

describe('report integrity and performance', () => {
  it('reconciles a 150-ticket clinic day with no lost or duplicated tickets (SC-004)', async () => {
    const statuses: string[] = [
      ...Array(60).fill('completed'),
      ...Array(10).fill('skipped'),
      ...Array(10).fill('no_show'),
      ...Array(10).fill('cancelled'),
      ...Array(20).fill('waiting'),
      ...Array(15).fill('called'),
      ...Array(15).fill('in_service'),
      ...Array(10).fill('on_hold'),
    ];
    expect(statuses).toHaveLength(150);
    inTransaction(db, () => {
      for (let i = 0; i < statuses.length; i += 1) {
        const status = statuses[i]!;
        const id = insertTicket({
          day: '2026-04-01',
          number: i + 1,
          status,
          roomId: status === 'completed' || status === 'in_service' ? 1 : null,
          createdAt: '2026-04-01T08:00:00.000Z',
          calledAt: status === 'completed' ? '2026-04-01T08:05:00.000Z' : null,
          serviceStartedAt: status === 'completed' ? '2026-04-01T08:10:00.000Z' : null,
          completedAt: status === 'completed' ? '2026-04-01T08:20:00.000Z' : null,
        });
        if (status === 'completed') addCalledEvent(id, '2026-04-01T08:05:00.000Z');
      }
    });

    const dupes = db
      .prepare(
        'SELECT day, number, COUNT(*) AS n FROM tickets GROUP BY day, number HAVING n > 1',
      )
      .all();
    expect(dupes).toEqual([]);
    const total = db.prepare('SELECT COUNT(*) AS n FROM tickets').get() as { n: number };
    expect(total.n).toBe(150);

    const res = await getJson(admin, '/api/reports/daily?date=2026-04-01');
    expect(res.statusCode).toBe(200);
    const summary = res.json();
    expect(summary).toMatchObject({
      issued: 150,
      completed: 60,
      skipped: 10,
      noShow: 10,
      cancelled: 10,
      unfinished: 60,
    });
    expect(
      summary.completed + summary.skipped + summary.noShow + summary.cancelled + summary.unfinished,
    ).toBe(150);
    expect(summary.avgWaitMinutes).toBe(5);
    expect(summary.avgServiceMinutes).toBe(10);
  });

  it('answers a 12-month summary and CSV export within 2 seconds for 55,000 tickets (SC-011)', async () => {
    const start = Date.UTC(2026, 0, 1);
    const insert = db.prepare(
      `INSERT INTO tickets
         (day, number, code, type, priority, visit_reason, pet_name, owner_name, status, room_id,
          arrival_seq, created_at, service_started_at, completed_at, updated_at)
       VALUES (?, ?, ?, 'walk_in', 'standard', 'Consultation', 'Bulk', 'Owner', ?, 1, ?, ?, ?, ?, ?)`,
    );
    const dayNumbers = new Map<string, number>();
    let arrival = 0;
    inTransaction(db, () => {
      for (let i = 0; i < 55_000; i += 1) {
        const date = new Date(start + (i % 365) * 24 * 3600 * 1000);
        const day = date.toISOString().slice(0, 10);
        const number = (dayNumbers.get(day) ?? 0) + 1;
        dayNumbers.set(day, number);
        arrival += 1;
        const created = `${day}T08:00:00.000Z`;
        const completed = i % 3 === 0;
        insert.run(
          day,
          number,
          `C${String(number).padStart(2, '0')}`,
          completed ? 'completed' : 'waiting',
          arrival,
          created,
          completed ? `${day}T08:10:00.000Z` : null,
          completed ? `${day}T08:20:00.000Z` : null,
          created,
        );
      }
    });

    const summaryStart = performance.now();
    const summaryRes = await getJson(admin, '/api/reports/summary?from=2026-01-01&to=2026-12-31');
    const summaryMs = performance.now() - summaryStart;
    expect(summaryRes.statusCode).toBe(200);
    expect(summaryMs).toBeLessThan(2000);
    const summary = summaryRes.json();
    expect(summary.days).toHaveLength(365);
    expect(summary.totals.issued).toBe(55_000);

    const csvStart = performance.now();
    const csvRes = await getJson(admin, '/api/reports/export.csv?from=2026-01-01&to=2026-12-31');
    const csvMs = performance.now() - csvStart;
    expect(csvRes.statusCode).toBe(200);
    expect(csvMs).toBeLessThan(2000);
    expect(csvRes.body.charCodeAt(0)).toBe(0xfeff);
    const lines = csvRes.body.split('\n').filter((line) => line.length > 0);
    expect(lines).toHaveLength(55_001);
    expect(lines[0]).toContain('day,number,type,priority');
  }, 60_000);
});
