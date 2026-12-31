import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.ts';
import type { AppConfig } from '../../src/config.ts';
import type { Db } from '../../src/db.ts';
import { requireAuth, requireRole } from '../../src/middleware/auth.ts';
import { createSession, createUser, hashPassword } from '../../src/services/auth.ts';
import { makeConfig, makeDb } from '../helpers.ts';

const repoRoot = fileURLToPath(new URL('../../..', import.meta.url));

interface Ctx {
  app: FastifyInstance;
  db: Db;
  config: AppConfig;
}

const cleanups: Array<() => Promise<void> | void> = [];

afterEach(async () => {
  while (cleanups.length) {
    const fn = cleanups.pop()!;
    await fn();
  }
});

async function setup(configure?: (app: FastifyInstance, db: Db, config: AppConfig) => void): Promise<Ctx> {
  const db = makeDb();
  const config = makeConfig();
  const app = buildApp({ db, config, staticDir: null });
  configure?.(app, db, config);
  await app.ready();
  cleanups.push(async () => {
    await app.close();
    db.close();
  });
  return { app, db, config };
}

function createAdmin(db: Db, username = 'admin', password = 'password123') {
  return createUser(db, {
    username,
    displayName: 'Admin User',
    role: 'admin',
    password,
  });
}

function sessionCookie(res: LightMyRequestResponse): string {
  const header = res.headers['set-cookie'];
  const raw = Array.isArray(header) ? header[0] : header;
  expect(raw).toBeTruthy();
  return String(raw).split(';')[0]!;
}

async function login(app: FastifyInstance, username: string, password: string) {
  return app.inject({ method: 'POST', url: '/api/auth/login', payload: { username, password } });
}

describe('staff authentication', () => {
  it('signs in with a valid account and sets a secure session cookie', async () => {
    const { app, db } = await setup();
    const user = createAdmin(db, 'ana', 'password123');
    expect((user as unknown as { password_hash?: string }).password_hash).toBeUndefined();

    const res = await login(app, 'ana', 'password123');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      user: { id: expect.any(Number), username: 'ana', displayName: 'Admin User', role: 'admin' },
    });
    const header = res.headers['set-cookie'];
    const raw = String(Array.isArray(header) ? header[0] : header);
    expect(raw).toContain('vetq_session=');
    expect(raw).toContain('HttpOnly');
    expect(raw).toContain('SameSite=Lax');
    expect(raw).toContain('Path=/');
    expect(raw).toContain('Max-Age=43200');

    const stored = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(user.id) as {
      password_hash: string;
    };
    expect(stored.password_hash.startsWith('scrypt$')).toBe(true);
    expect(stored.password_hash).not.toContain('password123');
  });

  it('rejects bad credentials, unknown users, and inactive accounts with the same error', async () => {
    const { app, db } = await setup();
    createAdmin(db, 'ana', 'password123');
    db.prepare("INSERT INTO users (username, display_name, role, password_hash, active, created_at) VALUES ('off','Off','clinical',?,0,'now')").run(
      hashPassword('password123'),
    );
    for (const [username, password] of [
      ['ana', 'wrongpassword'],
      ['ghost', 'password123'],
      ['off', 'password123'],
    ] as const) {
      const res = await login(app, username, password);
      expect(res.statusCode).toBe(401);
      expect(res.json().error.code).toBe('INVALID_CREDENTIALS');
    }
  });

  it('throttles after five failed attempts', async () => {
    const { app, db } = await setup();
    createAdmin(db, 'ana', 'password123');
    for (let i = 0; i < 5; i += 1) {
      const res = await login(app, 'ana', 'wrongpassword');
      expect(res.statusCode).toBe(401);
    }
    const blocked = await login(app, 'ana', 'password123');
    expect(blocked.statusCode).toBe(429);
    expect(blocked.json().error.code).toBe('TOO_MANY_ATTEMPTS');
  });

  it('supports me and logout and rejects tampered sessions', async () => {
    const { app, db } = await setup();
    createAdmin(db, 'ana', 'password123');
    const res = await login(app, 'ana', 'password123');
    const cookie = sessionCookie(res);

    const me = await app.inject({ method: 'GET', url: '/api/auth/me', headers: { cookie } });
    expect(me.statusCode).toBe(200);
    expect(me.json().user.username).toBe('ana');

    const anon = await app.inject({ method: 'GET', url: '/api/auth/me' });
    expect(anon.statusCode).toBe(401);
    expect(anon.json().error.code).toBe('UNAUTHENTICATED');

    const logout = await app.inject({ method: 'POST', url: '/api/auth/logout', headers: { cookie } });
    expect(logout.statusCode).toBe(204);
    const after = await app.inject({ method: 'GET', url: '/api/auth/me', headers: { cookie } });
    expect(after.statusCode).toBe(401);
  });

  it('expires sessions after 12 hours and extends them on activity', async () => {
    const { app, db } = await setup();
    const user = createAdmin(db, 'ana', 'password123');
    const created = createSession(db, user.id, new Date(Date.now() - 11.5 * 3600 * 1000));
    const cookie = `vetq_session=${created.token}`;

    const me = await app.inject({ method: 'GET', url: '/api/auth/me', headers: { cookie } });
    expect(me.statusCode).toBe(200);
    const refreshedHeader = me.headers['set-cookie'];
    const refreshed = String(Array.isArray(refreshedHeader) ? refreshedHeader[0] : refreshedHeader);
    expect(refreshed).toContain('vetq_session=');
    expect(refreshed).toContain('Max-Age=43200');
    const row = db.prepare('SELECT expires_at FROM sessions').get() as { expires_at: string };
    expect(new Date(row.expires_at).getTime()).toBeGreaterThan(new Date(created.expiresAt).getTime());

    db.prepare('UPDATE sessions SET expires_at = ?').run(new Date(Date.now() - 1000).toISOString());
    const expired = await app.inject({ method: 'GET', url: '/api/auth/me', headers: { cookie } });
    expect(expired.statusCode).toBe(401);
  });

  it('enforces role guards on protected routes', async () => {
    const { app, db } = await setup((a, d, cfg) => {
      a.get(
        '/api/_test/admin-only',
        { preHandler: [requireAuth(d, cfg), requireRole('admin')] },
        async () => ({ ok: true }),
      );
    });
    createAdmin(db, 'admin', 'password123');
    createUser(db, {
      username: 'recep',
      displayName: 'Reception',
      role: 'receptionist',
      password: 'password123',
    });

    const adminCookie = sessionCookie(await login(app, 'admin', 'password123'));
    const recepCookie = sessionCookie(await login(app, 'recep', 'password123'));

    const ok = await app.inject({
      method: 'GET',
      url: '/api/_test/admin-only',
      headers: { cookie: adminCookie },
    });
    expect(ok.statusCode).toBe(200);

    const forbidden = await app.inject({
      method: 'GET',
      url: '/api/_test/admin-only',
      headers: { cookie: recepCookie },
    });
    expect(forbidden.statusCode).toBe(403);
    expect(forbidden.json().error.code).toBe('FORBIDDEN');

    const anon = await app.inject({ method: 'GET', url: '/api/_test/admin-only' });
    expect(anon.statusCode).toBe(401);
  });

  it('creates the first administrator through the create-admin CLI', () => {
    const dir = mkdtempSync(join(tmpdir(), 'vetq-admin-'));
    cleanups.push(() => rmSync(dir, { recursive: true, force: true }));
    const args = [
      'server/scripts/create-admin.ts',
      '--username',
      'root',
      '--password',
      'secret123',
      '--name',
      'Root Admin',
    ];
    const first = spawnSync(process.execPath, args, {
      cwd: repoRoot,
      env: { ...process.env, DATA_DIR: dir, CLINIC_TZ: 'UTC' },
      encoding: 'utf8',
    });
    expect(first.status, first.stderr).toBe(0);
    expect(first.stdout).toContain('root');

    const duplicate = spawnSync(process.execPath, args, {
      cwd: repoRoot,
      env: { ...process.env, DATA_DIR: dir, CLINIC_TZ: 'UTC' },
      encoding: 'utf8',
    });
    expect(duplicate.status).not.toBe(0);
  });
});
