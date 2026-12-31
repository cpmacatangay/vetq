import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.ts';
import type { Db } from '../../src/db.ts';
import { createSession, createUser } from '../../src/services/auth.ts';
import { makeConfig, makeDb } from '../helpers.ts';

let app: FastifyInstance;
let db: Db;
let admin: string;
let adminId: number;
let recep: string;

beforeEach(async () => {
  db = makeDb('UTC');
  app = buildApp({ db, config: makeConfig({ clinicTz: 'UTC' }), staticDir: null });
  await app.ready();
  const adminUser = createUser(db, {
    username: 'admin',
    displayName: 'Admin User',
    role: 'admin',
    password: 'password123',
  });
  adminId = adminUser.id;
  admin = `vetq_session=${createSession(db, adminUser.id).token}`;
  const recepUser = createUser(db, {
    username: 'recep',
    displayName: 'Recep User',
    role: 'receptionist',
    password: 'password123',
  });
  recep = `vetq_session=${createSession(db, recepUser.id).token}`;
});

afterEach(async () => {
  await app.close();
  db.close();
});

async function request(
  method: 'GET' | 'POST' | 'PATCH' | 'PUT',
  url: string,
  cookie: string | null,
  payload?: unknown,
) {
  return app.inject({
    method,
    url,
    headers: cookie ? { cookie } : {},
    payload: payload as never,
  });
}

describe('admin authorization', () => {
  it('requires an authenticated administrator on every admin route', async () => {
    for (const [method, url] of [
      ['GET', '/api/admin/rooms'],
      ['GET', '/api/admin/visit-reasons'],
      ['GET', '/api/admin/users'],
      ['GET', '/api/admin/settings'],
    ] as const) {
      expect((await request(method, url, null)).statusCode).toBe(401);
      expect((await request(method, url, recep)).statusCode).toBe(403);
      expect((await request(method, url, admin)).statusCode).toBe(200);
    }
  });
});

describe('admin rooms', () => {
  it('creates, renames, deactivates, and protects the last active room', async () => {
    const list = await request('GET', '/api/admin/rooms', admin);
    expect(list.json().rooms).toEqual([
      { id: 1, name: 'Room 1', type: null, active: true, sortOrder: 1 },
    ]);

    const created = await request('POST', '/api/admin/rooms', admin, {
      name: 'Room 2',
      type: 'Vaccination',
      sortOrder: 2,
    });
    expect(created.statusCode).toBe(201);
    expect(created.json().room).toMatchObject({
      name: 'Room 2',
      type: 'Vaccination',
      active: true,
      sortOrder: 2,
    });
    const room2 = created.json().room.id as number;

    expect((await request('POST', '/api/admin/rooms', admin, { name: 'Room 2' })).statusCode).toBe(409);
    expect((await request('POST', '/api/admin/rooms', admin, { name: '' })).statusCode).toBe(400);
    expect(
      (await request('POST', '/api/admin/rooms', admin, { name: 'Room 3', sortOrder: 'x' })).statusCode,
    ).toBe(400);

    const patched = await request('PATCH', `/api/admin/rooms/${room2}`, admin, {
      name: 'Vaccination Room',
      active: false,
    });
    expect(patched.statusCode).toBe(200);
    expect(patched.json().room).toMatchObject({ name: 'Vaccination Room', active: false });

    const lastRoom = await request('PATCH', '/api/admin/rooms/1', admin, { active: false });
    expect(lastRoom.statusCode).toBe(409);
    expect(lastRoom.json().error.code).toBe('LAST_ROOM');

    await request('PATCH', `/api/admin/rooms/${room2}`, admin, { active: true });
    expect(
      (await request('PATCH', '/api/admin/rooms/1', admin, { active: false })).statusCode,
    ).toBe(200);
    expect((await request('PATCH', '/api/admin/rooms/999', admin, { active: false })).statusCode).toBe(404);
    expect(
      (await request('PATCH', `/api/admin/rooms/${room2}`, admin, { name: 'Room 1' })).statusCode,
    ).toBe(409);

    const audit = db
      .prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action IN ('room_created','room_updated')")
      .get() as { n: number };
    expect(audit.n).toBeGreaterThanOrEqual(4);
  });
});

describe('admin visit reasons', () => {
  it('creates, renames, deactivates, and protects the last active reason', async () => {
    const list = await request('GET', '/api/admin/visit-reasons', admin);
    expect(list.json().visitReasons).toHaveLength(5);
    expect(list.json().visitReasons[0]).toMatchObject({
      name: 'Consultation',
      prefix: 'C',
      active: true,
    });

    const created = await request('POST', '/api/admin/visit-reasons', admin, {
      name: 'Dental',
      sortOrder: 6,
    });
    expect(created.statusCode).toBe(201);
    expect(created.json().visitReason.prefix).toBe('D');
    const dental = created.json().visitReason.id as number;
    const duplicate = await request('POST', '/api/admin/visit-reasons', admin, { name: 'Dental' });
    expect(duplicate.statusCode).toBe(409);
    expect(duplicate.json().error.code).toBe('DUPLICATE_NAME');
    const duplicatePrefix = await request('POST', '/api/admin/visit-reasons', admin, {
      name: 'Vision',
      prefix: 'C',
    });
    expect(duplicatePrefix.statusCode).toBe(409);
    expect(duplicatePrefix.json().error.code).toBe('DUPLICATE_PREFIX');
    const badPrefix = await request('POST', '/api/admin/visit-reasons', admin, {
      name: 'Eye Care',
      prefix: '12',
    });
    expect(badPrefix.statusCode).toBe(400);
    expect(badPrefix.json().error.details[0].field).toBe('prefix');
    expect(
      (await request('POST', '/api/admin/visit-reasons', admin, { name: '' })).statusCode,
    ).toBe(400);

    const renamed = await request('PATCH', `/api/admin/visit-reasons/${dental}`, admin, {
      name: 'Dental Care',
      prefix: 'DEN',
    });
    expect(renamed.statusCode).toBe(200);
    expect(renamed.json().visitReason.name).toBe('Dental Care');
    expect(renamed.json().visitReason.prefix).toBe('DEN');
    const prefixConflict = await request('PATCH', `/api/admin/visit-reasons/${dental}`, admin, {
      prefix: 'G',
    });
    expect(prefixConflict.statusCode).toBe(409);
    expect(prefixConflict.json().error.code).toBe('DUPLICATE_PREFIX');

    const activeIds = (
      (await request('GET', '/api/admin/visit-reasons', admin)).json().visitReasons as Array<{
        id: number;
        active: boolean;
      }>
    )
      .filter((r) => r.active)
      .map((r) => r.id);
    expect(activeIds).toHaveLength(6);
    for (let i = 0; i < activeIds.length; i += 1) {
      const res = await request('PATCH', `/api/admin/visit-reasons/${activeIds[i]}`, admin, {
        active: false,
      });
      if (i < activeIds.length - 1) {
        expect(res.statusCode).toBe(200);
      } else {
        expect(res.statusCode).toBe(409);
        expect(res.json().error.code).toBe('LAST_REASON');
      }
    }
    expect((await request('PATCH', '/api/admin/visit-reasons/999', admin, { active: false })).statusCode).toBe(404);
  });
});

describe('admin users', () => {
  it('creates users with validation, updates roles/status/password, and protects the last admin', async () => {
    const list = await request('GET', '/api/admin/users', admin);
    expect(list.statusCode).toBe(200);
    const users = list.json().users as Array<Record<string, unknown>>;
    expect(users.map((u) => u.username).sort()).toEqual(['admin', 'recep']);
    expect(users[0]).toHaveProperty('createdAt');
    expect(users[0]).not.toHaveProperty('password_hash');
    expect(users[0]).not.toHaveProperty('passwordHash');

    const created = await request('POST', '/api/admin/users', admin, {
      username: 'NewUser',
      displayName: 'New User',
      role: 'clinical',
      password: 'password123',
    });
    expect(created.statusCode).toBe(201);
    expect(created.json().user).toMatchObject({
      username: 'newuser',
      displayName: 'New User',
      role: 'clinical',
      active: true,
    });
    const newId = created.json().user.id as number;

    const dup = await request('POST', '/api/admin/users', admin, {
      username: 'newuser',
      displayName: 'Again',
      role: 'clinical',
      password: 'password123',
    });
    expect(dup.statusCode).toBe(409);
    expect(dup.json().error.code).toBe('DUPLICATE_USERNAME');
    expect(
      (await request('POST', '/api/admin/users', admin, {
        username: 'x',
        displayName: 'Bad',
        role: 'clinical',
        password: 'password123',
      })).statusCode,
    ).toBe(400);
    expect(
      (await request('POST', '/api/admin/users', admin, {
        username: 'shortpw',
        displayName: 'Bad',
        role: 'clinical',
        password: 'short',
      })).statusCode,
    ).toBe(400);
    expect(
      (await request('POST', '/api/admin/users', admin, {
        username: 'badrole',
        displayName: 'Bad',
        role: 'owner',
        password: 'password123',
      })).statusCode,
    ).toBe(400);

    const updated = await request('PATCH', `/api/admin/users/${newId}`, admin, {
      displayName: 'Renamed User',
      role: 'receptionist',
      active: false,
    });
    expect(updated.statusCode).toBe(200);
    expect(updated.json().user).toMatchObject({
      displayName: 'Renamed User',
      role: 'receptionist',
      active: false,
    });

    const loginInactive = await request('POST', '/api/auth/login', null, {
      username: 'newuser',
      password: 'password123',
    });
    expect(loginInactive.statusCode).toBe(401);

    const reactivated = await request('PATCH', `/api/admin/users/${newId}`, admin, {
      active: true,
      password: 'newpassword123',
    });
    expect(reactivated.statusCode).toBe(200);
    const oldPassword = await request('POST', '/api/auth/login', null, {
      username: 'newuser',
      password: 'password123',
    });
    expect(oldPassword.statusCode).toBe(401);
    const newPassword = await request('POST', '/api/auth/login', null, {
      username: 'newuser',
      password: 'newpassword123',
    });
    expect(newPassword.statusCode).toBe(200);

    const lastAdminDeactivate = await request('PATCH', `/api/admin/users/${adminId}`, admin, {
      active: false,
    });
    expect(lastAdminDeactivate.statusCode).toBe(409);
    expect(lastAdminDeactivate.json().error.code).toBe('LAST_ADMIN');
    const lastAdminDemote = await request('PATCH', `/api/admin/users/${adminId}`, admin, {
      role: 'clinical',
    });
    expect(lastAdminDemote.statusCode).toBe(409);
    expect(lastAdminDemote.json().error.code).toBe('LAST_ADMIN');

    const secondAdmin = await request('POST', '/api/admin/users', admin, {
      username: 'admin2',
      displayName: 'Admin Two',
      role: 'admin',
      password: 'password123',
    });
    expect(secondAdmin.statusCode).toBe(201);
    const secondAdminId = secondAdmin.json().user.id as number;
    expect(
      (await request('PATCH', `/api/admin/users/${secondAdminId}`, admin, { active: false })).statusCode,
    ).toBe(200);
    expect((await request('PATCH', '/api/admin/users/999', admin, { active: false })).statusCode).toBe(404);

    const audit = db
      .prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action IN ('user_created','user_updated')")
      .get() as { n: number };
    expect(audit.n).toBeGreaterThanOrEqual(4);
  });
});

describe('admin settings', () => {
  it('reads and updates validated settings and broadcasts a revision bump', async () => {
    const initial = await request('GET', '/api/admin/settings', admin);
    expect(initial.statusCode).toBe(200);
    expect(initial.json().settings).toEqual({
      clinic_timezone: 'UTC',
      operating_hours_open: '08:00',
      operating_hours_close: '18:00',
      appointments_before_walkins: 'true',
      announcements_enabled: 'true',
    });

    const revisionBefore = (
      await request('GET', '/api/public/board', null)
    ).json().revision as number;

    const put = await request('PUT', '/api/admin/settings', admin, {
      settings: {
        clinic_timezone: 'Asia/Manila',
        operating_hours_open: '09:30',
        operating_hours_close: '17:00',
        appointments_before_walkins: false,
        announcements_enabled: 'false',
      },
    });
    expect(put.statusCode).toBe(200);
    expect(put.json().settings).toEqual({
      clinic_timezone: 'Asia/Manila',
      operating_hours_open: '09:30',
      operating_hours_close: '17:00',
      appointments_before_walkins: 'false',
      announcements_enabled: 'false',
    });
    const readBack = await request('GET', '/api/admin/settings', admin);
    expect(readBack.json().settings).toEqual(put.json().settings);

    const revisionAfter = (await request('GET', '/api/public/board', null)).json()
      .revision as number;
    expect(revisionAfter).toBeGreaterThan(revisionBefore);

    const audit = db
      .prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'settings_updated'")
      .get() as { n: number };
    expect(audit.n).toBe(1);

    for (const bad of [
      { settings: { unknown_key: 'x' } },
      { settings: { announcements_enabled: 'yes' } },
      { settings: { operating_hours_open: '25:00' } },
      { settings: { clinic_timezone: 'Mars/Olympus' } },
      { settings: 'nope' },
    ]) {
      const res = await request('PUT', '/api/admin/settings', admin, bad);
      expect(res.statusCode, JSON.stringify(bad)).toBe(400);
    }
  });
});
