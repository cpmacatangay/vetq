import type { FastifyInstance } from 'fastify';
import type { AppConfig } from '../config.ts';
import type { Db } from '../db.ts';
import { AppError } from '../errors.ts';
import { requireAuth, requireRole } from '../middleware/auth.ts';
import { getClinicTimeZone } from '../services/settings.ts';
import { listAuditLog } from '../services/audit.ts';
import {
  deleteTicketHistory,
  purgeTicketsBefore,
} from '../services/history.ts';
import {
  createRoom,
  createStaffUser,
  createVisitReason,
  getAdminSettings,
  listRooms,
  listUsers,
  listVisitReasons,
  updateRoom,
  updateSettings,
  updateUser,
  updateVisitReason,
  type RoomPatch,
  type UserPatch,
  type VisitReasonPatch,
} from '../services/admin.ts';
import {
  validateDateOnly,
  validateIntInRange,
  validateLabel,
  validateName,
  validatePassword,
  validatePrefix,
  validateRole,
} from '../validation.ts';

export interface AdminRouteOptions {
  db: Db;
  config: AppConfig;
}

function parseId(raw: string | undefined): number {
  if (!raw || !/^\d+$/.test(raw)) throw new AppError(404, 'NOT_FOUND', 'Not found');
  return Number(raw);
}

function validateBoolean(value: unknown, field: string): boolean {
  if (typeof value !== 'boolean') {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid input', [
      { field, message: 'must be a boolean' },
    ]);
  }
  return value;
}

export function registerAdminRoutes(app: FastifyInstance, { db, config }: AdminRouteOptions): void {
  const auth = requireAuth(db, config);
  const adminOnly = requireRole('admin');
  const guard = { preHandler: [auth, adminOnly] };

  // Rooms
  app.get('/api/admin/rooms', guard, async () => ({ rooms: listRooms(db) }));

  app.post('/api/admin/rooms', guard, async (request, reply) => {
    const body = (request.body ?? {}) as Record<string, unknown>;
    const name = validateLabel(body.name, 'name');
    const type =
      body.type === undefined || body.type === null || body.type === ''
        ? null
        : validateLabel(body.type, 'type');
    const sortOrder =
      body.sortOrder === undefined ? 0 : validateIntInRange(body.sortOrder, 'sortOrder', 0, 10_000);
    const room = createRoom(db, app.hub, { name, type, sortOrder }, request.user!);
    return reply.status(201).send({ room });
  });

  app.patch('/api/admin/rooms/:id', guard, async (request) => {
    const params = request.params as { id?: string };
    const id = parseId(params.id);
    const body = (request.body ?? {}) as Record<string, unknown>;
    const patch: RoomPatch = {};
    if (body.name !== undefined) patch.name = validateLabel(body.name, 'name');
    if (body.type !== undefined) {
      patch.type = body.type === null || body.type === '' ? null : validateLabel(body.type, 'type');
    }
    if (body.active !== undefined) patch.active = validateBoolean(body.active, 'active');
    if (body.sortOrder !== undefined) {
      patch.sortOrder = validateIntInRange(body.sortOrder, 'sortOrder', 0, 10_000);
    }
    return { room: updateRoom(db, app.hub, id, patch, request.user!) };
  });

  // Visit reasons
  app.get('/api/admin/visit-reasons', guard, async () => ({ visitReasons: listVisitReasons(db) }));

  app.post('/api/admin/visit-reasons', guard, async (request, reply) => {
    const body = (request.body ?? {}) as Record<string, unknown>;
    const name = validateLabel(body.name, 'name');
    const prefix =
      body.prefix === undefined || body.prefix === null || body.prefix === ''
        ? null
        : validatePrefix(body.prefix);
    const sortOrder =
      body.sortOrder === undefined ? 0 : validateIntInRange(body.sortOrder, 'sortOrder', 0, 10_000);
    const visitReason = createVisitReason(
      db,
      app.hub,
      { name, prefix, sortOrder },
      request.user!,
    );
    return reply.status(201).send({ visitReason });
  });

  app.patch('/api/admin/visit-reasons/:id', guard, async (request) => {
    const params = request.params as { id?: string };
    const id = parseId(params.id);
    const body = (request.body ?? {}) as Record<string, unknown>;
    const patch: VisitReasonPatch = {};
    if (body.name !== undefined) patch.name = validateLabel(body.name, 'name');
    if (body.prefix !== undefined) patch.prefix = validatePrefix(body.prefix);
    if (body.active !== undefined) patch.active = validateBoolean(body.active, 'active');
    if (body.sortOrder !== undefined) {
      patch.sortOrder = validateIntInRange(body.sortOrder, 'sortOrder', 0, 10_000);
    }
    return { visitReason: updateVisitReason(db, app.hub, id, patch, request.user!) };
  });

  // Users
  app.get('/api/admin/users', guard, async () => ({ users: listUsers(db) }));

  app.post('/api/admin/users', guard, async (request, reply) => {
    const body = (request.body ?? {}) as Record<string, unknown>;
    const user = createStaffUser(
      db,
      app.hub,
      {
        username: body.username as string,
        displayName: body.displayName as string,
        role: body.role as string,
        password: body.password as string,
      },
      request.user!,
    );
    return reply.status(201).send({ user });
  });

  app.patch('/api/admin/users/:id', guard, async (request) => {
    const params = request.params as { id?: string };
    const id = parseId(params.id);
    const body = (request.body ?? {}) as Record<string, unknown>;
    const patch: UserPatch = {};
    if (body.displayName !== undefined) {
      patch.displayName = validateName(body.displayName, 'displayName');
    }
    if (body.role !== undefined) patch.role = validateRole(body.role);
    if (body.active !== undefined) patch.active = validateBoolean(body.active, 'active');
    if (body.password !== undefined) patch.password = validatePassword(body.password);
    return { user: updateUser(db, app.hub, id, patch, request.user!) };
  });

  // Settings
  app.get('/api/admin/settings', guard, async () => ({ settings: getAdminSettings(db) }));

  app.put('/api/admin/settings', guard, async (request) => {
    const body = (request.body ?? {}) as Record<string, unknown>;
    return { settings: updateSettings(db, app.hub, body.settings, request.user!) };
  });

  // Audit log
  app.get('/api/admin/audit-log', guard, async (request) => {
    const query = (request.query ?? {}) as Record<string, unknown>;
    const from =
      typeof query.from === 'string' && query.from !== ''
        ? validateDateOnly(query.from, 'from')
        : null;
    const to =
      typeof query.to === 'string' && query.to !== '' ? validateDateOnly(query.to, 'to') : null;
    let actorId: number | null = null;
    if (typeof query.actorId === 'string' && query.actorId !== '') {
      if (!/^\d+$/.test(query.actorId)) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid input', [
          { field: 'actorId', message: 'must be a positive integer' },
        ]);
      }
      actorId = validateIntInRange(Number(query.actorId), 'actorId', 1, 1_000_000_000);
    }
    let action: string | null = null;
    if (typeof query.action === 'string' && query.action !== '') {
      const trimmed = query.action.trim();
      if (trimmed.length > 100) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid input', [
          { field: 'action', message: 'must be at most 100 characters' },
        ]);
      }
      action = trimmed.length > 0 ? trimmed : null;
    }
    let limit = 50;
    if (typeof query.limit === 'string' && query.limit !== '') {
      if (!/^\d+$/.test(query.limit)) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid input', [
          { field: 'limit', message: 'must be an integer between 1 and 200' },
        ]);
      }
      limit = validateIntInRange(Number(query.limit), 'limit', 1, 200);
    }
    let offset = 0;
    if (typeof query.offset === 'string' && query.offset !== '') {
      if (!/^\d+$/.test(query.offset)) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid input', [
          { field: 'offset', message: 'must be a non-negative integer' },
        ]);
      }
      offset = validateIntInRange(Number(query.offset), 'offset', 0, 1_000_000_000);
    }
    return listAuditLog(
      db,
      { from, to, actorId, action, limit, offset },
      { clinicTz: getClinicTimeZone(db, config.clinicTz) },
    );
  });

  // Ticket history deletion (FR-032)
  app.delete('/api/admin/tickets/:id', guard, async (request) => {
    const query = (request.query ?? {}) as Record<string, unknown>;
    if (query.confirm !== 'true') {
      throw new AppError(400, 'CONFIRMATION_REQUIRED', 'Confirmation is required');
    }
    const params = request.params as { id?: string };
    const id = parseId(params.id);
    return deleteTicketHistory(db, app.hub, id, request.user!);
  });

  app.post('/api/admin/tickets/purge', guard, async (request) => {
    const body = (request.body ?? {}) as Record<string, unknown>;
    const beforeDate = validateDateOnly(body.beforeDate, 'beforeDate');
    if (body.confirm !== true) {
      throw new AppError(400, 'CONFIRMATION_REQUIRED', 'Confirmation is required');
    }
    return purgeTicketsBefore(db, app.hub, beforeDate, request.user!);
  });
}
