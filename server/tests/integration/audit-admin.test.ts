import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.ts';
import { inTransaction, type Db } from '../../src/db.ts';
import { createSession, createUser } from '../../src/services/auth.ts';
import { writeAudit } from '../../src/services/audit.ts';
import { makeConfig, makeDb } from '../helpers.ts';

interface Session {
  id: number;
  cookie: string;
}

let app: FastifyInstance;
let db: Db;
let admin: Session;
let recep: Session;

beforeEach(async () => {
  db = makeDb('UTC');
  app = buildApp({ db, config: makeConfig({ clinicTz: 'UTC' }), staticDir: null });
  await app.ready();
  const mk = (role: 'admin' | 'receptionist', username: string, displayName: string) => {
    const user = createUser(db, { username, displayName, role, password: 'password123' });
    return { id: user.id, cookie: `vetq_session=${createSession(db, user.id).token}` };
  };
  admin = mk('admin', 'admin', 'Admin User');
  recep = mk('receptionist', 'recep', 'Recep User');
});

afterEach(async () => {
  await app.close();
  db.close();
});

async function getAudit(url: string, cookie: string | null = admin.cookie) {
  return app.inject({
    method: 'GET',
    url,
    headers: cookie ? { cookie } : {},
  });
}

describe('GET /api/admin/audit-log', () => {
  beforeEach(() => {
    writeAudit(db, {
      actorUserId: admin.id,
      action: 'ticket_called',
      entityType: 'ticket',
      entityId: 7,
      details: { number: 7 },
      createdAt: '2026-05-01T10:00:00.000Z',
    });
    writeAudit(db, {
      actorUserId: recep.id,
      action: 'ticket_skipped',
      entityType: 'ticket',
      entityId: 8,
      createdAt: '2026-05-01T11:00:00.000Z',
    });
    writeAudit(db, {
      actorUserId: admin.id,
      action: 'settings_updated',
      entityType: 'setting',
      entityId: null,
      details: { values: {} },
      createdAt: '2026-05-02T09:00:00.000Z',
    });
    writeAudit(db, {
      actorUserId: null,
      action: 'ticket_created',
      entityType: 'ticket',
      entityId: 9,
      details: { number: 9 },
      createdAt: '2026-05-02T10:00:00.000Z',
    });
    writeAudit(db, {
      actorUserId: recep.id,
      action: 'login',
      entityType: 'session',
      entityId: 2,
      createdAt: '2026-05-03T08:00:00.000Z',
    });
    writeAudit(db, {
      actorUserId: admin.id,
      action: 'ticket_called',
      entityType: 'ticket',
      entityId: 10,
      details: { number: 10 },
      createdAt: '2026-05-03T09:00:00.000Z',
    });
  });

  it('returns newest-first entries with actor names and parsed details', async () => {
    const res = await getAudit('/api/admin/audit-log');
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.total).toBe(6);
    expect(body.entries).toHaveLength(6);
    expect(body.entries.map((e: { id: number }) => e.id)).toEqual([6, 5, 4, 3, 2, 1]);
    expect(body.entries[0]).toEqual({
      id: 6,
      actorName: 'Admin User',
      action: 'ticket_called',
      entityType: 'ticket',
      entityId: '10',
      details: { number: 10 },
      createdAt: '2026-05-03T09:00:00.000Z',
    });
    expect(body.entries[2]).toMatchObject({ actorName: null, action: 'ticket_created' });
    expect(body.entries[3]).toMatchObject({ details: { values: {} } });
  });

  it('filters by action, actor, clinic-local date range, and paginates', async () => {
    const byAction = await getAudit('/api/admin/audit-log?action=ticket_called');
    expect(byAction.json().total).toBe(2);
    expect(byAction.json().entries.map((e: { entityId: string }) => e.entityId)).toEqual([
      '10',
      '7',
    ]);

    const byActor = await getAudit(`/api/admin/audit-log?actorId=${recep.id}`);
    expect(byActor.json().total).toBe(2);
    expect(
      byActor.json().entries.every((e: { actorName: string }) => e.actorName === 'Recep User'),
    ).toBe(true);

    const byDate = await getAudit('/api/admin/audit-log?from=2026-05-02&to=2026-05-02');
    expect(byDate.json().total).toBe(2);
    expect(byDate.json().entries.map((e: { action: string }) => e.action)).toEqual([
      'ticket_created',
      'settings_updated',
    ]);

    const combined = await getAudit(
      '/api/admin/audit-log?action=ticket_called&from=2026-05-03&to=2026-05-03',
    );
    expect(combined.json().total).toBe(1);
    expect(combined.json().entries[0].entityId).toBe('10');

    const page1 = await getAudit('/api/admin/audit-log?limit=2&offset=0');
    expect(page1.json().total).toBe(6);
    expect(page1.json().entries.map((e: { id: number }) => e.id)).toEqual([6, 5]);
    const page3 = await getAudit('/api/admin/audit-log?limit=2&offset=4');
    expect(page3.json().entries.map((e: { id: number }) => e.id)).toEqual([2, 1]);
    const beyond = await getAudit('/api/admin/audit-log?limit=2&offset=10');
    expect(beyond.json().entries).toEqual([]);
    expect(beyond.json().total).toBe(6);
  });

  it('validates filters and restricts access to administrators', async () => {
    for (const url of [
      '/api/admin/audit-log?limit=0',
      '/api/admin/audit-log?limit=500',
      '/api/admin/audit-log?offset=-1',
      '/api/admin/audit-log?actorId=abc',
      '/api/admin/audit-log?from=2026-02-30',
      '/api/admin/audit-log?to=nope',
    ]) {
      const res = await getAudit(url);
      expect(res.statusCode, url).toBe(400);
    }
    expect((await getAudit('/api/admin/audit-log', null)).statusCode).toBe(401);
    expect((await getAudit('/api/admin/audit-log', recep.cookie)).statusCode).toBe(403);
  });
});

describe('ticket history deletion', () => {
  it('requires confirmation, removes a ticket and its events, keeps audit and records the deletion', async () => {
    const created = await app.inject({
      method: 'POST',
      url: '/api/tickets',
      headers: { cookie: admin.cookie },
      payload: { visitReasonId: 1, petName: 'Luna', ownerName: 'Maria' },
    });
    expect(created.statusCode).toBe(201);
    const ticketId = created.json().ticket.id as number;
    const called = await app.inject({
      method: 'POST',
      url: '/api/queue/call-next',
      headers: { cookie: admin.cookie },
      payload: { roomId: 1 },
    });
    expect(called.statusCode).toBe(200);
    const detail = await app.inject({
      method: 'GET',
      url: `/api/tickets/${ticketId}`,
      headers: { cookie: admin.cookie },
    });
    expect(detail.json().events).toHaveLength(2);
    const day = detail.json().ticket.day as string;

    const noConfirm = await app.inject({
      method: 'DELETE',
      url: `/api/admin/tickets/${ticketId}`,
      headers: { cookie: admin.cookie },
    });
    expect(noConfirm.statusCode).toBe(400);
    expect(noConfirm.json().error.code).toBe('CONFIRMATION_REQUIRED');
    const falseConfirm = await app.inject({
      method: 'DELETE',
      url: `/api/admin/tickets/${ticketId}?confirm=false`,
      headers: { cookie: admin.cookie },
    });
    expect(falseConfirm.statusCode).toBe(400);

    const forbidden = await app.inject({
      method: 'DELETE',
      url: `/api/admin/tickets/${ticketId}?confirm=true`,
      headers: { cookie: recep.cookie },
    });
    expect(forbidden.statusCode).toBe(403);

    const deleted = await app.inject({
      method: 'DELETE',
      url: `/api/admin/tickets/${ticketId}?confirm=true`,
      headers: { cookie: admin.cookie },
    });
    expect(deleted.statusCode).toBe(200);
    expect(deleted.json()).toEqual({ deleted: 1 });

    expect(
      (
        await app.inject({
          method: 'GET',
          url: `/api/tickets/${ticketId}`,
          headers: { cookie: admin.cookie },
        })
      ).statusCode,
    ).toBe(404);
    const list = await app.inject({
      method: 'GET',
      url: `/api/tickets?day=${day}&status=called`,
      headers: { cookie: admin.cookie },
    });
    expect(list.json().tickets).toEqual([]);
    expect((db.prepare('SELECT COUNT(*) AS n FROM tickets').get() as { n: number }).n).toBe(0);
    expect(
      (db.prepare('SELECT COUNT(*) AS n FROM ticket_events').get() as { n: number }).n,
    ).toBe(0);

    const audits = db
      .prepare('SELECT action, entity_id, details FROM audit_log ORDER BY id ASC')
      .all() as Array<{ action: string; entity_id: string | null; details: string | null }>;
    const actions = audits.map((a) => a.action);
    expect(actions).toContain('ticket_created');
    expect(actions).toContain('ticket_called');
    expect(actions).toContain('tickets_deleted');
    const deletion = audits.find((a) => a.action === 'tickets_deleted')!;
    expect(deletion.entity_id).toBe(String(ticketId));
    expect(JSON.parse(deletion.details ?? '{}')).toMatchObject({
      ticketId,
      day,
      number: 'C01',
    });

    const again = await app.inject({
      method: 'DELETE',
      url: `/api/admin/tickets/${ticketId}?confirm=true`,
      headers: { cookie: admin.cookie },
    });
    expect(again.statusCode).toBe(404);
  });

  it('clears appointment links when deleting an appointment ticket', async () => {
    const appointment = await app.inject({
      method: 'POST',
      url: '/api/appointments',
      headers: { cookie: admin.cookie },
      payload: {
        code: 'DEL123',
        scheduledAt: new Date(Date.now() + 3600 * 1000).toISOString(),
        petName: 'Milo',
        ownerName: 'Ana',
        visitReasonId: 1,
      },
    });
    expect(appointment.statusCode).toBe(201);
    const checkIn = await app.inject({
      method: 'POST',
      url: '/api/kiosk/appointments/check-in',
      payload: { code: 'DEL123' },
    });
    expect(checkIn.statusCode).toBe(201);
    const appointments = await app.inject({
      method: 'GET',
      url: '/api/appointments',
      headers: { cookie: admin.cookie },
    });
    const ticketId = appointments.json().appointments[0].ticketId as number;
    expect(ticketId).toBeTruthy();

    const deleted = await app.inject({
      method: 'DELETE',
      url: `/api/admin/tickets/${ticketId}?confirm=true`,
      headers: { cookie: admin.cookie },
    });
    expect(deleted.statusCode).toBe(200);
    const after = await app.inject({
      method: 'GET',
      url: '/api/appointments',
      headers: { cookie: admin.cookie },
    });
    expect(after.json().appointments[0]).toMatchObject({ status: 'checked_in', ticketId: null });
  });

  it('purges tickets before a date with confirmation, keeping audit rows intact', async () => {
    const insertTicket = db.prepare(
      `INSERT INTO tickets
         (day, number, code, type, priority, visit_reason, pet_name, owner_name, status, arrival_seq, created_at, updated_at)
       VALUES (?, ?, ?, 'walk_in', 'standard', 'Consultation', ?, 'Owner', 'waiting', ?, ?, ?)`,
    );
    const ids = inTransaction(db, () => {
      const result: number[] = [];
      const rows: Array<[string, number, string]> = [
        ['2026-01-01', 1, 'Old1'],
        ['2026-01-01', 2, 'Old2'],
        ['2026-01-05', 1, 'Keep1'],
        ['2026-06-01', 1, 'Keep2'],
      ];
      rows.forEach(([day, number, pet], index) => {
        const code = `C${String(number).padStart(2, '0')}`;
        const res = insertTicket.run(day, number, code, pet, index + 1, `${day}T08:00:00.000Z`, `${day}T08:00:00.000Z`);
        const id = Number(res.lastInsertRowid);
        result.push(id);
        db.prepare(
          `INSERT INTO ticket_events (ticket_id, action, from_status, to_status, note, created_at)
           VALUES (?, 'created', NULL, 'waiting', NULL, ?)`,
        ).run(id, `${day}T08:00:00.000Z`);
      });
      db.prepare(
        `INSERT INTO appointments (code, scheduled_at, pet_name, owner_name, visit_reason_id, status, ticket_id, created_at)
         VALUES ('OLD001', '2026-01-01T09:00:00.000Z', 'Old1', 'Owner', 1, 'checked_in', ?, '2026-01-01T08:00:00.000Z')`,
      ).run(result[0]!);
      writeAudit(db, {
        actorUserId: admin.id,
        action: 'ticket_created',
        entityType: 'ticket',
        entityId: result[0]!,
        createdAt: '2026-01-01T08:00:00.000Z',
      });
      return result;
    });

    const noConfirm = await app.inject({
      method: 'POST',
      url: '/api/admin/tickets/purge',
      headers: { cookie: admin.cookie },
      payload: { beforeDate: '2026-01-03' },
    });
    expect(noConfirm.statusCode).toBe(400);
    expect(noConfirm.json().error.code).toBe('CONFIRMATION_REQUIRED');
    const falseConfirm = await app.inject({
      method: 'POST',
      url: '/api/admin/tickets/purge',
      headers: { cookie: admin.cookie },
      payload: { beforeDate: '2026-01-03', confirm: false },
    });
    expect(falseConfirm.statusCode).toBe(400);
    const badDate = await app.inject({
      method: 'POST',
      url: '/api/admin/tickets/purge',
      headers: { cookie: admin.cookie },
      payload: { beforeDate: '2026-01-xx', confirm: true },
    });
    expect(badDate.statusCode).toBe(400);
    expect(badDate.json().error.details[0].field).toBe('beforeDate');
    const forbidden = await app.inject({
      method: 'POST',
      url: '/api/admin/tickets/purge',
      headers: { cookie: recep.cookie },
      payload: { beforeDate: '2026-01-03', confirm: true },
    });
    expect(forbidden.statusCode).toBe(403);

    const purged = await app.inject({
      method: 'POST',
      url: '/api/admin/tickets/purge',
      headers: { cookie: admin.cookie },
      payload: { beforeDate: '2026-01-03', confirm: true },
    });
    expect(purged.statusCode).toBe(200);
    expect(purged.json()).toEqual({ deleted: 2 });

    const remaining = db
      .prepare('SELECT id, day FROM tickets ORDER BY day ASC')
      .all() as Array<{ id: number; day: string }>;
    expect(remaining.map((r) => r.day)).toEqual(['2026-01-05', '2026-06-01']);
    const orphanEvents = db
      .prepare('SELECT COUNT(*) AS n FROM ticket_events WHERE ticket_id IN (?, ?)')
      .get(ids[0]!, ids[1]!) as { n: number };
    expect(orphanEvents.n).toBe(0);
    const appointment = db
      .prepare("SELECT ticket_id FROM appointments WHERE code = 'OLD001'")
      .get() as { ticket_id: number | null };
    expect(appointment.ticket_id).toBeNull();

    const auditRows = db
      .prepare('SELECT action, details FROM audit_log ORDER BY id ASC')
      .all() as Array<{ action: string; details: string | null }>;
    expect(auditRows.filter((a) => a.action === 'ticket_created')).toHaveLength(1);
    const deletion = auditRows.filter((a) => a.action === 'tickets_deleted');
    expect(deletion).toHaveLength(1);
    expect(JSON.parse(deletion[0]!.details ?? '{}')).toMatchObject({
      purgedBefore: '2026-01-03',
      deleted: 2,
    });

    expect(() => db.prepare("UPDATE audit_log SET action = 'x'").run()).toThrow(/append-only/);
    expect(() => db.prepare('DELETE FROM audit_log').run()).toThrow(/append-only/);

    const second = await app.inject({
      method: 'POST',
      url: '/api/admin/tickets/purge',
      headers: { cookie: admin.cookie },
      payload: { beforeDate: '2026-01-03', confirm: true },
    });
    expect(second.json()).toEqual({ deleted: 0 });
    const count = db.prepare('SELECT COUNT(*) AS n FROM audit_log').get() as { n: number };
    expect(count.n).toBe(3);
  });
});
