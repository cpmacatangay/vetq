import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Fastify, {
  type FastifyError,
  type FastifyInstance,
  type FastifyReply,
  type FastifyRequest,
} from 'fastify';
import cookie from '@fastify/cookie';
import fastifyStatic from '@fastify/static';
import type { AppConfig } from './config.ts';
import type { Db } from './db.ts';
import { AppError } from './errors.ts';
import { isFastifyValidationError } from './middleware/validate.ts';
import { registerPublicRateLimit, type RateLimitOptions } from './middleware/rate-limit.ts';
import { registerAdminRoutes } from './routes/admin.ts';
import { registerAppointmentsRoutes } from './routes/appointments.ts';
import { registerAuthRoutes } from './routes/auth.ts';
import { registerEventsRoutes } from './routes/events.ts';
import { registerKioskRoutes } from './routes/kiosk.ts';
import { registerPublicRoutes } from './routes/public.ts';
import { registerQueueRoutes } from './routes/queue.ts';
import { registerReportsRoutes } from './routes/reports.ts';
import { RevisionHub } from './services/revision-hub.ts';
import type { AnnouncementSynthesizer } from './services/tts.ts';

export interface BuildAppOptions {
  db: Db;
  config: AppConfig;
  staticDir?: string | null;
  heartbeatMs?: number;
  logger?: boolean;
  rateLimit?: RateLimitOptions;
  tts?: AnnouncementSynthesizer | null;
}

const DEFAULT_STATIC_DIR = fileURLToPath(new URL('../../client/dist', import.meta.url));
const SPA_ROUTES = ['/', '/kiosk', '/display', '/staff', '/admin', '/login'];

export function buildApp(options: BuildAppOptions): FastifyInstance {
  const { db, config } = options;
  const staticDir = options.staticDir === undefined ? DEFAULT_STATIC_DIR : options.staticDir;
  const heartbeatMs = options.heartbeatMs ?? 15_000;
  const app = Fastify({ logger: options.logger ?? false });

  app.decorate('hub', new RevisionHub());
  app.register(cookie);
  registerPublicRateLimit(app, options.rateLimit);

  const indexPath = staticDir ? join(staticDir, 'index.html') : null;
  const spaHandler = async (_request: FastifyRequest, reply: FastifyReply) => {
    if (!indexPath || !existsSync(indexPath)) {
      return reply.status(503).type('text/plain').send('Client build missing. Run npm run build.');
    }
    return reply.type('text/html; charset=utf-8').send(readFileSync(indexPath, 'utf8'));
  };
  for (const route of SPA_ROUTES) {
    app.get(route, spaHandler);
  }

  if (staticDir && existsSync(staticDir)) {
    app.register(fastifyStatic, { root: staticDir, prefix: '/', wildcard: false, index: false });
  }

  app.get('/api/health', async () => ({ ok: true }));
  registerEventsRoutes(app, { db, heartbeatMs });
  registerAuthRoutes(app, { db, config });
  registerKioskRoutes(app, { db, config });
  registerQueueRoutes(app, { db, config });
  registerPublicRoutes(app, { db, config, tts: options.tts ?? null });
  registerAppointmentsRoutes(app, { db, config });
  registerAdminRoutes(app, { db, config });
  registerReportsRoutes(app, { db, config });

  app.setNotFoundHandler((_request, reply) =>
    reply.status(404).send({ error: { code: 'NOT_FOUND', message: 'Not found' } }),
  );

  app.setErrorHandler((error: FastifyError, request, reply) => {
    if (error instanceof AppError) {
      return reply.status(error.statusCode).send({
        error: {
          code: error.code,
          message: error.message,
          ...(error.details !== undefined ? { details: error.details } : {}),
        },
      });
    }
    if (isFastifyValidationError(error)) {
      return reply.status(400).send({
        error: {
          code: 'VALIDATION_ERROR',
          message: error.message,
          details: (error as { validation?: unknown }).validation ?? [],
        },
      });
    }
    request.log.error(error);
    return reply
      .status(500)
      .send({ error: { code: 'INTERNAL_ERROR', message: 'Internal server error' } });
  });

  return app;
}
