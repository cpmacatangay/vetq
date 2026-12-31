import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.ts';
import type { Db } from '../../src/db.ts';
import { makeConfig, makeDb } from '../helpers.ts';

const UUID_A = '3b9a7c2e-1f4a-4d6b-8c2a-9f1e2d3c4b5a';
const UUID_B = '6f2c8d1a-7b3e-4a9c-9d0e-1a2b3c4d5e6f';
const UUID_C = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d';

let app: FastifyInstance;
let db: Db;

beforeEach(async () => {
  db = makeDb('UTC');
  app = buildApp({ db, config: makeConfig({ clinicTz: 'UTC' }), staticDir: null });
  await app.ready();
});

afterEach(async () => {
  await app.close();
  db.close();
});

function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

async function createTicket(
  overrides: Partial<{ requestId: string; visitReasonId: number; petName: string; ownerName: string }> = {},
) {
  return app.inject({
    method: 'POST',
    url: '/api/kiosk/tickets',
    payload: {
      requestId: UUID_A,
      visitReasonId: 1,
      petName: 'Luna',
      ownerName: 'Maria Santos',
      ...overrides,
    },
  });
}

describe('GET /api/kiosk/bootstrap', () => {
  it('returns only active visit reasons in sort order', async () => {
    db.prepare("UPDATE visit_reasons SET active = 0 WHERE name = 'Grooming'").run();
    const res = await app.inject({ method: 'GET', url: '/api/kiosk/bootstrap' });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.clinicName).toBe('VetQ Clinic');
    expect(body.visitReasons.map((r: { name: string }) => r.name)).toEqual([
      'Consultation',
      'Vaccination',
      'Check-up',
      'Other',
    ]);
  });
});

describe('POST /api/kiosk/tickets', () => {
  it('issues sequential daily tickets with a waiting position and wait range', async () => {
    const first = await createTicket();
    expect(first.statusCode).toBe(201);
    expect(first.json().ticket).toEqual({
      number: 'C01',
      day: todayUtc(),
      petName: 'Luna',
      position: 1,
      estimatedWait: { minMinutes: 0, maxMinutes: 0 },
    });

    const second = await createTicket({ requestId: UUID_B, petName: 'Milo', ownerName: 'Ana' });
    expect(second.statusCode).toBe(201);
    const t2 = second.json().ticket;
    expect(t2.number).toBe('C02');
    expect(t2.position).toBe(2);
    expect(t2.estimatedWait).toEqual({ minMinutes: 10, maxMinutes: 20 });

    const third = await createTicket({ requestId: UUID_C, petName: 'Coco', ownerName: 'Ben' });
    const t3 = third.json().ticket;
    expect(t3.number).toBe('C03');
    expect(t3.position).toBe(3);
    const width = t3.estimatedWait.maxMinutes - t3.estimatedWait.minMinutes;
    const midpoint = (t3.estimatedWait.minMinutes + t3.estimatedWait.maxMinutes) / 2;
    expect(width).toBeLessThanOrEqual(0.5 * midpoint + 10);

    const row = db
      .prepare('SELECT type, priority, status, visit_reason, pet_name, owner_name, arrival_seq FROM tickets WHERE number = 1')
      .get() as {
      type: string;
      priority: string;
      status: string;
      visit_reason: string;
      pet_name: string;
      owner_name: string;
      arrival_seq: number;
    };
    expect(row).toMatchObject({
      type: 'walk_in',
      priority: 'standard',
      status: 'waiting',
      visit_reason: 'Consultation',
      pet_name: 'Luna',
      owner_name: 'Maria Santos',
    });
    expect(row.arrival_seq).toBeGreaterThan(0);

    const event = db.prepare("SELECT action, to_status FROM ticket_events WHERE ticket_id = 1").get() as {
      action: string;
      to_status: string;
    };
    expect(event).toEqual({ action: 'created', to_status: 'waiting' });

    const audit = db.prepare("SELECT action FROM audit_log WHERE action = 'ticket_created'").get();
    expect(audit).toBeTruthy();
  });

  it('does not require contact details and ignores extra fields', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/kiosk/tickets',
      payload: {
        requestId: UUID_A,
        visitReasonId: 2,
        petName: 'Luna',
        ownerName: 'Maria',
        phone: '09170000000',
        email: 'maria@example.com',
      },
    });
    expect(res.statusCode).toBe(201);
    const columns = (db.prepare('PRAGMA table_info(tickets)').all() as Array<{ name: string }>).map(
      (c) => c.name,
    );
    expect(columns).not.toContain('phone');
    expect(columns).not.toContain('email');
  });

  it('is idempotent per requestId', async () => {
    const first = await createTicket();
    expect(first.statusCode).toBe(201);
    const replay = await createTicket();
    expect(replay.statusCode).toBe(200);
    expect(replay.json().ticket.number).toBe(first.json().ticket.number);
    const count = db.prepare('SELECT COUNT(*) AS n FROM tickets').get() as { n: number };
    expect(count.n).toBe(1);
    const requests = db.prepare('SELECT COUNT(*) AS n FROM kiosk_requests').get() as { n: number };
    expect(requests.n).toBe(1);
  });

  it('rejects invalid input with field details', async () => {
    const cases: Array<[Record<string, unknown>, string]> = [
      [{ requestId: 'not-a-uuid' }, 'requestId'],
      [{ requestId: undefined }, 'requestId'],
      [{ visitReasonId: 999 }, 'visitReasonId'],
      [{ visitReasonId: 'one' }, 'visitReasonId'],
      [{ petName: '' }, 'petName'],
      [{ petName: 'x'.repeat(61) }, 'petName'],
      [{ ownerName: 'Bad\u0007Name' }, 'ownerName'],
      [{ ownerName: undefined }, 'ownerName'],
    ];
    for (const [override, field] of cases) {
      const res = await createTicket(override as never);
      expect(res.statusCode, JSON.stringify(override)).toBe(400);
      const body = res.json();
      expect(body.error.code).toBe('VALIDATION_ERROR');
      expect(body.error.details[0].field).toBe(field);
    }
    expect((db.prepare('SELECT COUNT(*) AS n FROM tickets').get() as { n: number }).n).toBe(0);
  });

  it('rejects inactive visit reasons', async () => {
    db.prepare("UPDATE visit_reasons SET active = 0 WHERE id = 1").run();
    const res = await createTicket();
    expect(res.statusCode).toBe(400);
    expect(res.json().error.details[0].field).toBe('visitReasonId');
  });

  it('numbers tickets per visit reason prefix with daily per-reason sequence', async () => {
    const first = await createTicket();
    const grooming = await createTicket({ requestId: UUID_B, visitReasonId: 3 });
    const secondConsult = await createTicket({ requestId: UUID_C });
    const secondGrooming = await createTicket({
      requestId: '44444444-4444-4444-8444-444444444444',
      visitReasonId: 3,
    });
    expect(first.json().ticket.number).toBe('C01');
    expect(grooming.json().ticket.number).toBe('G01');
    expect(secondConsult.json().ticket.number).toBe('C02');
    expect(secondGrooming.json().ticket.number).toBe('G02');
  });

  it('resets numbering on a new clinic day while keeping per-day uniqueness', async () => {
    db.prepare(
      `INSERT INTO tickets (day, number, code, type, priority, visit_reason, pet_name, owner_name, status, arrival_seq, created_at, updated_at)
       VALUES ('2000-01-01', 1, 'K01', 'walk_in', 'standard', 'Check-up', 'Old', 'Owner', 'completed', 1, 'x', 'x')`,
    ).run();
    db.prepare("INSERT INTO ticket_counter (day, last_number) VALUES ('2000-01-01', 1)").run();

    const first = await createTicket();
    expect(first.statusCode).toBe(201);
    expect(first.json().ticket.number).toBe('C01');
    expect(first.json().ticket.day).toBe(todayUtc());
    const second = await createTicket({ requestId: UUID_B });
    expect(second.json().ticket.number).toBe('C02');
  });

  it('issues unique numbers under simultaneous kiosk submissions', async () => {
    const ids = [
      '11111111-1111-4111-8111-111111111111',
      '22222222-2222-4222-8222-222222222222',
      '33333333-3333-4333-8333-333333333333',
      '44444444-4444-4444-8444-444444444444',
      '55555555-5555-4555-8555-555555555555',
    ];
    const results = await Promise.all(ids.map((requestId) => createTicket({ requestId })));
    expect(results.map((r) => r.statusCode)).toEqual([201, 201, 201, 201, 201]);
    const numbers = results.map((r) => r.json().ticket.number).sort();
    expect(numbers).toEqual(['C01', 'C02', 'C03', 'C04', 'C05']);
  });
});

describe('GET /api/kiosk/tickets/{number}', () => {
  it('returns only number, status, position, estimate, and room for today', async () => {
    const created = await createTicket();
    const number = created.json().ticket.number;
    const res = await app.inject({ method: 'GET', url: `/api/kiosk/tickets/${number}` });
    expect(res.statusCode).toBe(200);
    expect(res.body).not.toContain('Luna');
    expect(res.body).not.toContain('Maria');
    expect(res.body).not.toContain('Consultation');
    expect(res.body).not.toContain('petName');
    const ticket = res.json().ticket;
    expect(Object.keys(ticket).sort()).toEqual(
      ['estimatedWait', 'number', 'position', 'roomName', 'status'].sort(),
    );
    expect(ticket).toEqual({
      number,
      status: 'waiting',
      position: 1,
      estimatedWait: { minMinutes: 0, maxMinutes: 0 },
      roomName: null,
    });
  });

  it('shows the room when called and clears position and estimate', async () => {
    const created = await createTicket();
    const number = created.json().ticket.number;
    db.prepare("UPDATE tickets SET status = 'called', room_id = 1, called_at = ? WHERE id = 1").run(
      new Date().toISOString(),
    );
    const res = await app.inject({ method: 'GET', url: `/api/kiosk/tickets/${number}` });
    expect(res.statusCode).toBe(200);
    expect(res.json().ticket).toEqual({
      number,
      status: 'called',
      position: null,
      estimatedWait: null,
      roomName: 'Room 1',
    });
  });

  it('returns null position, estimate, and room for completed tickets', async () => {
    const created = await createTicket();
    const number = created.json().ticket.number;
    db.prepare("UPDATE tickets SET status = 'completed', completed_at = ? WHERE id = 1").run(
      new Date().toISOString(),
    );
    const res = await app.inject({ method: 'GET', url: `/api/kiosk/tickets/${number}` });
    expect(res.json().ticket).toEqual({
      number,
      status: 'completed',
      position: null,
      estimatedWait: null,
      roomName: null,
    });
  });

  it('returns 404 TICKET_NOT_FOUND for unknown or previous-day tickets', async () => {
    const unknown = await app.inject({ method: 'GET', url: '/api/kiosk/tickets/99' });
    expect(unknown.statusCode).toBe(404);
    expect(unknown.json().error.code).toBe('TICKET_NOT_FOUND');

    db.prepare(
      `INSERT INTO tickets (day, number, code, type, priority, visit_reason, pet_name, owner_name, status, arrival_seq, created_at, updated_at)
       VALUES ('2000-01-01', 77, 'K77', 'walk_in', 'standard', 'Check-up', 'Old', 'Owner', 'waiting', 1, 'x', 'x')`,
    ).run();
    const previous = await app.inject({ method: 'GET', url: '/api/kiosk/tickets/K77' });
    expect(previous.statusCode).toBe(404);
    expect(previous.json().error.code).toBe('TICKET_NOT_FOUND');
  });
});
