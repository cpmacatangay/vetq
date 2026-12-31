import type { FastifyInstance } from 'fastify';
import type { AppConfig } from '../config.ts';
import type { Db } from '../db.ts';
import { AppError } from '../errors.ts';
import { requireAuth } from '../middleware/auth.ts';
import { writeAudit } from '../services/audit.ts';
import {
  createSession,
  deleteSession,
  findUserByUsername,
  LoginThrottle,
  verifyPassword,
} from '../services/auth.ts';

export interface AuthRouteOptions {
  db: Db;
  config: AppConfig;
}

export function registerAuthRoutes(app: FastifyInstance, { db, config }: AuthRouteOptions): void {
  const throttle = new LoginThrottle();

  app.post('/api/auth/login', async (request, reply) => {
    const body = (request.body ?? {}) as { username?: unknown; password?: unknown };
    if (typeof body.username !== 'string' || typeof body.password !== 'string') {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid input', [
        { field: 'username', message: 'username and password are required' },
      ]);
    }
    const username = body.username.trim().toLowerCase();
    const throttleKey = `${username}|${request.ip}`;
    if (throttle.isBlocked(throttleKey)) {
      throw new AppError(429, 'TOO_MANY_ATTEMPTS', 'Too many failed sign-in attempts; try again later');
    }
    const record = findUserByUsername(db, username);
    const valid =
      record !== null && record.active && verifyPassword(body.password, record.passwordHash);
    if (!record || !valid) {
      throttle.recordFailure(throttleKey);
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid username or password');
    }
    throttle.reset(throttleKey);
    const session = createSession(db, record.user.id);
    writeAudit(db, {
      actorUserId: record.user.id,
      action: 'login',
      entityType: 'session',
      entityId: record.user.id,
    });
    reply.setCookie(config.session.cookieName, session.token, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: config.session.maxAgeHours * 3600,
    });
    return { user: record.user };
  });

  app.post(
    '/api/auth/logout',
    { preHandler: [requireAuth(db, config)] },
    async (request, reply) => {
      const token = request.cookies?.[config.session.cookieName];
      if (token) deleteSession(db, token);
      writeAudit(db, {
        actorUserId: request.user?.id ?? null,
        action: 'logout',
        entityType: 'session',
        entityId: request.user?.id ?? null,
      });
      reply.clearCookie(config.session.cookieName, { path: '/' });
      return reply.status(204).send();
    },
  );

  app.get(
    '/api/auth/me',
    { preHandler: [requireAuth(db, config)] },
    async (request) => ({ user: request.user }),
  );
}
