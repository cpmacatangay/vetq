import { describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.ts';
import { makeConfig, makeDb } from '../helpers.ts';

describe('public rate limiting', () => {
  it('allows 60 kiosk/public requests per minute per IP and then returns 429 RATE_LIMITED', async () => {
    const app = buildApp({
      db: makeDb(),
      config: makeConfig(),
      staticDir: null,
    });
    await app.ready();
    for (let i = 0; i < 60; i += 1) {
      const res = await app.inject({ method: 'GET', url: '/api/kiosk/bootstrap' });
      expect(res.statusCode, `request ${i + 1}`).toBe(200);
    }
    const limited = await app.inject({ method: 'GET', url: '/api/kiosk/bootstrap' });
    expect(limited.statusCode).toBe(429);
    expect(limited.json().error.code).toBe('RATE_LIMITED');
    const board = await app.inject({ method: 'GET', url: '/api/public/board' });
    expect(board.statusCode).toBe(429);
    const health = await app.inject({ method: 'GET', url: '/api/health' });
    expect(health.statusCode).toBe(200);
    await app.close();
  });

  it('isolates limits per IP and resets the window over time', async () => {
    let clock = 1_000_000;
    const app = buildApp({
      db: makeDb(),
      config: makeConfig(),
      staticDir: null,
      rateLimit: { limit: 2, windowMs: 1000, now: () => clock },
    });
    await app.ready();

    const request = (url: string, remoteAddress: string) =>
      app.inject({ method: 'GET', url, remoteAddress });

    expect((await request('/api/kiosk/bootstrap', '10.0.0.1')).statusCode).toBe(200);
    expect((await request('/api/public/board', '10.0.0.1')).statusCode).toBe(200);
    expect((await request('/api/kiosk/bootstrap', '10.0.0.1')).statusCode).toBe(429);
    expect((await request('/api/kiosk/bootstrap', '10.0.0.2')).statusCode).toBe(200);

    clock += 1001;
    expect((await request('/api/kiosk/bootstrap', '10.0.0.1')).statusCode).toBe(200);
    await app.close();
  });
});
