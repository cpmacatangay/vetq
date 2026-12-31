import type { AddressInfo } from 'node:net';
import type { FastifyInstance } from 'fastify';
import { describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.ts';
import type { Db } from '../../src/db.ts';
import { mutateWithRevision } from '../../src/services/revision.ts';
import { makeConfig, makeDb } from '../helpers.ts';

interface Running {
  app: FastifyInstance;
  db: Db;
  baseUrl: string;
}

async function start(heartbeatMs = 15_000): Promise<Running> {
  const db = makeDb();
  const app = buildApp({ db, config: makeConfig(), staticDir: null, heartbeatMs });
  await app.listen({ port: 0, host: '127.0.0.1' });
  const addr = app.server.address() as AddressInfo;
  return { app, db, baseUrl: `http://127.0.0.1:${addr.port}` };
}

interface Stream {
  res: Response;
  readUntil: (predicate: (text: string) => boolean, timeoutMs?: number) => Promise<string>;
  close: () => Promise<void>;
}

async function openStream(baseUrl: string): Promise<Stream> {
  const controller = new AbortController();
  const res = await fetch(`${baseUrl}/api/events`, { signal: controller.signal });
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  async function readUntil(
    predicate: (text: string) => boolean,
    timeoutMs = 3000,
  ): Promise<string> {
    const deadline = Date.now() + timeoutMs;
    while (!predicate(buffer)) {
      const remaining = deadline - Date.now();
      if (remaining <= 0) {
        throw new Error(`timed out waiting for SSE; buffer=${JSON.stringify(buffer)}`);
      }
      const chunk = await Promise.race([
        reader.read(),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('read timeout')), remaining),
        ),
      ]);
      if (chunk.done) break;
      buffer += decoder.decode(chunk.value, { stream: true });
    }
    if (!predicate(buffer)) {
      throw new Error(`stream ended; buffer=${JSON.stringify(buffer)}`);
    }
    return buffer;
  }
  return {
    res,
    readUntil,
    close: async () => {
      controller.abort();
      try {
        await reader.cancel();
      } catch {
        // stream already closed by abort
      }
    },
  };
}

describe('SSE /api/events', () => {
  it('sends SSE headers, retry hint, and the initial revision', async () => {
    const s = await start();
    const stream = await openStream(s.baseUrl);
    expect(stream.res.status).toBe(200);
    expect(stream.res.headers.get('content-type')).toContain('text/event-stream');
    expect(stream.res.headers.get('cache-control')).toContain('no-cache');
    expect(stream.res.headers.get('x-accel-buffering')).toBe('no');
    const text = await stream.readUntil(
      (t) => t.includes('retry: 2000') && t.includes('event: revision') && t.includes('"revision":0'),
    );
    expect(text).toContain('event: revision');
    await stream.close();
    await s.app.close();
    s.db.close();
  });

  it('broadcasts a change event after a committed mutation', async () => {
    const s = await start();
    const stream = await openStream(s.baseUrl);
    await stream.readUntil((t) => t.includes('event: revision'));
    mutateWithRevision(s.db, s.app.hub, () => 1);
    const text = await stream.readUntil(
      (t) => t.includes('event: change') && t.includes('"revision":1'),
    );
    expect(text).toContain('event: change');
    await stream.close();
    await s.app.close();
    s.db.close();
  });

  it('sends periodic heartbeat comments', async () => {
    const s = await start(30);
    const stream = await openStream(s.baseUrl);
    const text = await stream.readUntil((t) => t.includes(': ping'));
    expect(text).toContain(': ping');
    await stream.close();
    await s.app.close();
    s.db.close();
  });
});
