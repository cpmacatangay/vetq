import type { FastifyInstance, preHandlerHookHandler } from 'fastify';
import type { AppConfig } from '../config.ts';
import type { Db } from '../db.ts';
import type { LifecycleAction } from '../domain/lifecycle.ts';
import { AppError } from '../errors.ts';
import { requireAuth, requireRole } from '../middleware/auth.ts';
import {
  callNext,
  createStaffWalkInTicket,
  getQueueSnapshot,
  getSummaryById,
  getTicketDetail,
  listTickets,
  performTicketAction,
  TICKET_STATUSES,
  transferTicket,
} from '../services/queue.ts';
import { getClinicTimeZone } from '../services/settings.ts';
import { setTicketPriority, type TicketStatus } from '../services/tickets.ts';
import {
  validateDateOnly,
  validateIntInRange,
  validateName,
  validateRequiredText,
} from '../validation.ts';

export interface QueueRouteOptions {
  db: Db;
  config: AppConfig;
}

function parseId(raw: string | undefined): number {
  if (!raw || !/^\d+$/.test(raw)) throw new AppError(404, 'NOT_FOUND', 'Ticket not found');
  return Number(raw);
}

function parseNote(body: unknown): string | undefined {
  if (body === null || body === undefined) return undefined;
  const value = (body as { note?: unknown }).note;
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string') {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid input', [
      { field: 'note', message: 'must be a string' },
    ]);
  }
  const trimmed = value.trim();
  if (trimmed.length > 300) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid input', [
      { field: 'note', message: 'must be at most 300 characters' },
    ]);
  }
  return trimmed.length > 0 ? trimmed : undefined;
}

export function registerQueueRoutes(app: FastifyInstance, { db, config }: QueueRouteOptions): void {
  const auth = requireAuth(db, config);
  const anyStaff = requireRole('receptionist', 'clinical', 'admin');
  const clinicStaff = requireRole('clinical', 'admin');
  const frontDesk = requireRole('receptionist', 'admin');

  app.get('/api/queue', { preHandler: [auth] }, async () =>
    getQueueSnapshot(db, { clinicTz: getClinicTimeZone(db, config.clinicTz) }),
  );

  app.get('/api/tickets', { preHandler: [auth] }, async (request) => {
    const query = (request.query ?? {}) as Record<string, unknown>;
    const day =
      typeof query.day === 'string' && query.day !== ''
        ? validateDateOnly(query.day, 'day')
        : null;
    let status: TicketStatus | null = null;
    if (typeof query.status === 'string' && query.status !== '') {
      if (!(TICKET_STATUSES as readonly string[]).includes(query.status)) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid input', [
          { field: 'status', message: 'unknown ticket status' },
        ]);
      }
      status = query.status as TicketStatus;
    }
    let q: string | null = null;
    if (typeof query.q === 'string' && query.q !== '') {
      const trimmed = query.q.trim();
      if (trimmed.length > 60) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid input', [
          { field: 'q', message: 'must be at most 60 characters' },
        ]);
      }
      q = trimmed.length > 0 ? trimmed : null;
    }
    return {
      tickets: listTickets(
        db,
        { day, status, q },
        { clinicTz: getClinicTimeZone(db, config.clinicTz) },
      ),
    };
  });

  app.get('/api/tickets/:id', { preHandler: [auth] }, async (request) => {
    const params = request.params as { id?: string };
    return getTicketDetail(db, parseId(params.id));
  });

  app.post(
    '/api/tickets',
    { preHandler: [auth, frontDesk] },
    async (request, reply) => {
      const body = (request.body ?? {}) as Record<string, unknown>;
      const visitReasonId = validateIntInRange(body.visitReasonId, 'visitReasonId', 1, 1_000_000);
      const petName = validateName(body.petName, 'petName');
      const ownerName = validateName(body.ownerName, 'ownerName');
      const ticket = createStaffWalkInTicket(
        db,
        app.hub,
        { visitReasonId, petName, ownerName },
        request.user!,
        { clinicTz: getClinicTimeZone(db, config.clinicTz) },
      );
      return reply.status(201).send({ ticket });
    },
  );

  app.post(
    '/api/queue/call-next',
    { preHandler: [auth, anyStaff] },
    async (request) => {
      const body = (request.body ?? {}) as Record<string, unknown>;
      const roomId = validateIntInRange(body.roomId, 'roomId', 1, 1_000_000);
      let confirmOccupied = false;
      if (body.confirmOccupied !== undefined) {
        if (typeof body.confirmOccupied !== 'boolean') {
          throw new AppError(400, 'VALIDATION_ERROR', 'Invalid input', [
            { field: 'confirmOccupied', message: 'must be a boolean' },
          ]);
        }
        confirmOccupied = body.confirmOccupied;
      }
      const ticket = callNext(db, app.hub, { roomId, confirmOccupied }, request.user!, {
        clinicTz: getClinicTimeZone(db, config.clinicTz),
      });
      return { ticket };
    },
  );

  const registerAction = (
    path: string,
    action: Exclude<LifecycleAction, 'call'>,
    preHandler: preHandlerHookHandler[],
  ) => {
    app.post(`/api/tickets/:id/${path}`, { preHandler }, async (request) => {
      const params = request.params as { id?: string };
      const ticketId = parseId(params.id);
      const note = action === 'skip' ? parseNote(request.body) : undefined;
      const ticket = performTicketAction(db, app.hub, ticketId, action, request.user!, { note });
      return { ticket };
    });
  };

  app.post(
    '/api/tickets/:id/priority',
    { preHandler: [auth, anyStaff] },
    async (request) => {
      const params = request.params as { id?: string };
      const ticketId = parseId(params.id);
      const body = (request.body ?? {}) as Record<string, unknown>;
      if (body.priority !== 'urgent' && body.priority !== 'standard') {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid input', [
          { field: 'priority', message: "must be 'urgent' or 'standard'" },
        ]);
      }
      const priority = body.priority;
      const reason = priority === 'urgent' ? validateRequiredText(body.reason, 'reason', 200) : undefined;
      const row = setTicketPriority(db, app.hub, ticketId, { priority, reason }, request.user!);
      return { ticket: getSummaryById(db, row.id) };
    },
  );

  app.post(
    '/api/tickets/:id/transfer',
    { preHandler: [auth, anyStaff] },
    async (request) => {
      const params = request.params as { id?: string };
      const ticketId = parseId(params.id);
      const body = (request.body ?? {}) as Record<string, unknown>;
      const roomId = validateIntInRange(body.roomId, 'roomId', 1, 1_000_000);
      let confirmOccupied = false;
      if (body.confirmOccupied !== undefined) {
        if (typeof body.confirmOccupied !== 'boolean') {
          throw new AppError(400, 'VALIDATION_ERROR', 'Invalid input', [
            { field: 'confirmOccupied', message: 'must be a boolean' },
          ]);
        }
        confirmOccupied = body.confirmOccupied;
      }
      const ticket = transferTicket(
        db,
        app.hub,
        ticketId,
        { roomId, confirmOccupied },
        request.user!,
        { clinicTz: getClinicTimeZone(db, config.clinicTz) },
      );
      return { ticket };
    },
  );

  registerAction('recall', 'recall', [auth, anyStaff]);
  registerAction('start', 'start', [auth, anyStaff]);
  registerAction('complete', 'complete', [auth, clinicStaff]);
  registerAction('skip', 'skip', [auth, anyStaff]);
  registerAction('no-show', 'no_show', [auth, anyStaff]);
  registerAction('hold', 'hold', [auth, anyStaff]);
  registerAction('return', 'return', [auth, anyStaff]);
  registerAction('cancel', 'cancel', [auth, frontDesk]);
}
