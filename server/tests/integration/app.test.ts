import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.ts';
import { AppError } from '../../src/errors.ts';
import { makeConfig, makeDb } from '../helpers.ts';

const staticDir = mkdtempSync(join(tmpdir(), 'vetq-static-'));
writeFileSync(join(staticDir, 'index.html'), '<!doctype html><div id="root">VetQ SPA</div>');

let app: FastifyInstance;

beforeAll(async () => {
  app = buildApp({ db: makeDb(), config: makeConfig(), staticDir });
  app.get('/api/_test/validation-error', async () => {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid input', [
      { field: 'petName', message: 'required, 1-60 characters' },
    ]);
  });
  app.get('/api/_test/crash', async () => {
    throw new Error('unexpected explosion');
  });
  await app.ready();
});

afterAll(async () => {
  await app.close();
  rmSync(staticDir, { recursive: true, force: true });
});

describe('app skeleton', () => {
  it('serves the health endpoint', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true });
  });

  it('returns the JSON error envelope for unknown API routes', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/does-not-exist' });
    expect(res.statusCode).toBe(404);
    const body = res.json();
    expect(body.error.code).toBe('NOT_FOUND');
    expect(typeof body.error.message).toBe('string');
  });

  it('formats validation errors with field details', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/_test/validation-error' });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Invalid input',
        details: [{ field: 'petName', message: 'required, 1-60 characters' }],
      },
    });
  });

  it('hides internal error details behind INTERNAL_ERROR', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/_test/crash' });
    expect(res.statusCode).toBe(500);
    const body = res.json();
    expect(body.error.code).toBe('INTERNAL_ERROR');
    expect(JSON.stringify(body)).not.toContain('unexpected explosion');
  });

  it('serves the SPA shell on the UI routes', async () => {
    for (const url of ['/kiosk', '/display', '/staff', '/admin', '/login']) {
      const res = await app.inject({ method: 'GET', url });
      expect(res.statusCode, url).toBe(200);
      expect(res.headers['content-type']).toContain('text/html');
      expect(res.body).toContain('VetQ SPA');
    }
  });
});
