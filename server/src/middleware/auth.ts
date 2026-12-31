import type { FastifyReply, FastifyRequest, preHandlerHookHandler } from 'fastify';
import type { AppConfig } from '../config.ts';
import type { Db } from '../db.ts';
import { AppError } from '../errors.ts';
import { authenticateSession, type SessionUser } from '../services/auth.ts';
import type { Role } from '../validation.ts';

declare module 'fastify' {
  interface FastifyRequest {
    user?: SessionUser;
  }
}

export function requireAuth(db: Db, config: AppConfig): preHandlerHookHandler {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    const token = request.cookies?.[config.session.cookieName];
    const user = authenticateSession(db, token);
    if (!user) {
      throw new AppError(401, 'UNAUTHENTICATED', 'Sign in is required');
    }
    request.user = user;
    reply.setCookie(config.session.cookieName, token!, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: config.session.maxAgeHours * 3600,
    });
  };
}

export function requireRole(...roles: Role[]): preHandlerHookHandler {
  return async (request: FastifyRequest, _reply: FastifyReply) => {
    if (!request.user) {
      throw new AppError(401, 'UNAUTHENTICATED', 'Sign in is required');
    }
    if (!roles.includes(request.user.role)) {
      throw new AppError(403, 'FORBIDDEN', 'You do not have permission for this action');
    }
  };
}
