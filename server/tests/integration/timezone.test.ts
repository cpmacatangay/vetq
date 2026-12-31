import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.ts';
import type { Db } from '../../src/db.ts';
import { createSession, createUser } from '../../src/services/auth.ts';
import { getClinicTimeZone } from '../../src/services/settings.ts';
import { makeConfig, makeDb } from '../helpers.ts';

let app: FastifyInstance;
let db: Db;
let adminCookie: string;

beforeEach(async () => {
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

async function setTimezone(timezone: string) {
  const res = await app.inject({
    method: 'PUT',
    url: '/api/admin/settings',
    headers: { cookie: adminCookie },
    payload: { settings: { clinic_timezone: timezone } },
  });
  expect(res.statusCode).toBe(200);
  expect(res.json().settings.clinic_timezone).toBe(timezone);
}

describe('clinic timezone setting', () => {
  it('exposes the resolved clinic timezone and falls back to env config', async () => {
    expect(getClinicTimeZone(db, 'Asia/Manila')).toBe('UTC');
    expect((await app.inject({ method: 'GET', url: '/api/clinic/timezone' })).json()).toEqual({
      timezone: 'UTC',
    });

    await setTimezone('Asia/Manila');
    expect(getClinicTimeZone(db, 'UTC')).toBe('Asia/Manila');
    expect((await app.inject({ method: 'GET', url: '/api/clinic/timezone' })).json()).toEqual({
      timezone: 'Asia/Manila',
    });
  });

  it('uses the persisted setting for clinic-day ticket, queue, kiosk lookup, and public board filters', async () => {
    await setTimezone('Pacific/Pago_Pago');
    const created = await app.inject({
      method: 'POST',
      url: '/api/kiosk/tickets',
      payload: {
        requestId: crypto.randomUUID(),
        visitReasonId: 1,
        petName: 'Luna',
        ownerName: 'Maria',
      },
    });
    expect(created.statusCode).toBe(201);
    const number = created.json().ticket.number as number;

    const queueBefore = await app.inject({
      method: 'GET',
      url: '/api/queue',
      headers: { cookie: adminCookie },
    });
    expect(queueBefore.json().waiting.map((t: { number: number }) => t.number)).toContain(number);
    const boardBefore = await app.inject({ method: 'GET', url: '/api/public/board' });
    expect(boardBefore.json().next.map((t: { number: number }) => t.number)).toContain(number);
    const lookupBefore = await app.inject({
      method: 'GET',
      url: `/api/kiosk/tickets/${number}`,
    });
    expect(lookupBefore.statusCode).toBe(200);

    // Pago Pago (UTC-11) and Kiritimati (UTC+14) calendar dates always differ.
    await setTimezone('Pacific/Kiritimati');
    const queueAfter = await app.inject({
      method: 'GET',
      url: '/api/queue',
      headers: { cookie: adminCookie },
    });
    expect(queueAfter.json().waiting.map((t: { number: number }) => t.number)).not.toContain(number);
    const boardAfter = await app.inject({ method: 'GET', url: '/api/public/board' });
    expect(boardAfter.json().next.map((t: { number: number }) => t.number)).not.toContain(number);
    const lookupAfter = await app.inject({
      method: 'GET',
      url: `/api/kiosk/tickets/${number}`,
    });
    expect(lookupAfter.statusCode).toBe(404);
  });
});
