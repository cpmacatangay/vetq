import type { ServerResponse } from 'node:http';
import type { FastifyInstance } from 'fastify';
import type { Db } from '../db.ts';
import { getRevision } from '../services/revision.ts';

export interface EventsRouteOptions {
  db: Db;
  heartbeatMs: number;
}

export function registerEventsRoutes(
  app: FastifyInstance,
  { db, heartbeatMs }: EventsRouteOptions,
): void {
  const active = new Set<ServerResponse>();

  app.addHook('onClose', async () => {
    for (const res of active) {
      try {
        res.end();
      } catch {
        // connection already gone
      }
    }
    active.clear();
  });

  app.get('/api/events', (request, reply) => {
    reply.hijack();
    const res = reply.raw;
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.write('retry: 2000\n\n');
    res.write(`event: revision\ndata: {"revision":${getRevision(db)}}\n\n`);
    active.add(res);

    let done = false;
    const ping = setInterval(() => {
      if (!res.writableEnded) res.write(': ping\n\n');
    }, heartbeatMs);
    const unsubscribe = app.hub.subscribe((revision) => {
      if (!res.writableEnded) {
        res.write(`event: change\ndata: {"revision":${revision}}\n\n`);
      }
    });
    const cleanup = () => {
      if (done) return;
      done = true;
      clearInterval(ping);
      unsubscribe();
      active.delete(res);
    };
    request.raw.on('close', cleanup);
    res.on('close', cleanup);
  });
}
