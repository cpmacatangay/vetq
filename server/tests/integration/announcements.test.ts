import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../../src/app.ts';
import type { Db } from '../../src/db.ts';
import { createSession, createUser } from '../../src/services/auth.ts';
import type { AnnouncementSynthesizer } from '../../src/services/tts.ts';
import { KokoroAnnouncementSynthesizer } from '../../src/services/tts.ts';
import { makeConfig, makeDb } from '../helpers.ts';

const cleanups: Array<() => Promise<void> | void> = [];

afterEach(async () => {
  while (cleanups.length) {
    const fn = cleanups.pop()!;
    await fn();
  }
});

async function setup(tts: AnnouncementSynthesizer | null) {
  const db: Db = makeDb('UTC');
  const app: FastifyInstance = buildApp({
    db,
    config: makeConfig({ clinicTz: 'UTC' }),
    staticDir: null,
    tts,
  });
  await app.ready();
  cleanups.push(async () => {
    await app.close();
    db.close();
  });
  const admin = createUser(db, {
    username: 'admin',
    displayName: 'Admin User',
    role: 'admin',
    password: 'password123',
  });
  const cookie = `vetq_session=${createSession(db, admin.id).token}`;
  return { app, db, cookie };
}

async function createCalledTicket(app: FastifyInstance, cookie: string) {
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
  const called = await app.inject({
    method: 'POST',
    url: '/api/queue/call-next',
    headers: { cookie },
    payload: { roomId: 1 },
  });
  expect(called.statusCode).toBe(200);
  return created.json().ticket.number as string;
}

describe('GET /api/public/announcements/{number}', () => {
  it('synthesizes speech for a called ticket using its code and current room', async () => {
    const texts: string[] = [];
    const tts: AnnouncementSynthesizer = {
      synthesize: vi.fn(async (text: string) => {
        texts.push(text);
        return Buffer.from(`wav:${text}`);
      }),
    };
    const { app, cookie } = await setup(tts);
    const number = await createCalledTicket(app, cookie);
    expect(number).toBe('C01');

    const res = await app.inject({ method: 'GET', url: '/api/public/announcements/C01' });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('audio/wav');
    expect(res.rawPayload).toEqual(Buffer.from('wav:Ticket C01, Room 1'));
    expect(texts).toEqual(['Ticket C01, Room 1']);

    const lower = await app.inject({ method: 'GET', url: '/api/public/announcements/c01' });
    expect(lower.statusCode).toBe(200);
    expect(lower.rawPayload).toEqual(Buffer.from('wav:Ticket C01, Room 1'));

    const room2 = await app.inject({
      method: 'POST',
      url: '/api/admin/rooms',
      headers: { cookie },
      payload: { name: 'Room 2' },
    });
    const room2Id = room2.json().room.id as number;
    const detail = await app.inject({
      method: 'GET',
      url: '/api/tickets',
      headers: { cookie },
    });
    const ticketId = detail.json().tickets[0].id as number;
    const transferred = await app.inject({
      method: 'POST',
      url: `/api/tickets/${ticketId}/transfer`,
      headers: { cookie },
      payload: { roomId: room2Id },
    });
    expect(transferred.statusCode).toBe(200);
    const moved = await app.inject({ method: 'GET', url: '/api/public/announcements/C01' });
    expect(moved.rawPayload).toEqual(Buffer.from('wav:Ticket C01, Room 2'));
  });

  it('returns 404 for missing or not-called tickets and 503 when TTS is unavailable', async () => {
    const { app, cookie } = await setup({
      synthesize: vi.fn(async () => null),
    });
    expect((await app.inject({ method: 'GET', url: '/api/public/announcements/C99' })).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: '/api/public/announcements/bad!x' })).statusCode).toBe(404);
    const { app: noTts } = await setup(null);
    expect((await noTts.inject({ method: 'GET', url: '/api/public/announcements/C01' })).statusCode).toBe(503);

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
    const waiting = await app.inject({ method: 'GET', url: '/api/public/announcements/C01' });
    expect(waiting.statusCode).toBe(404);
    const called = await app.inject({
      method: 'POST',
      url: '/api/queue/call-next',
      headers: { cookie },
      payload: { roomId: 1 },
    });
    expect(called.statusCode).toBe(200);
    const unavailable = await app.inject({ method: 'GET', url: '/api/public/announcements/C01' });
    expect(unavailable.statusCode).toBe(503);
    const body = unavailable.json();
    expect(body.error.code).toBe('TTS_UNAVAILABLE');
  });

  it('reports unavailable quickly when the local Kokoro model is missing', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'vetq-tts-'));
    cleanups.push(() => rmSync(dir, { recursive: true, force: true }));
    const synth = new KokoroAnnouncementSynthesizer(dir, 'af_heart');
    expect(await synth.synthesize('Ticket C01, Room 1')).toBeNull();
  });
});
