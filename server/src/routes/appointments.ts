import type { FastifyInstance } from 'fastify';
import type { AppConfig } from '../config.ts';
import type { Db } from '../db.ts';
import { AppError } from '../errors.ts';
import { requireAuth, requireRole } from '../middleware/auth.ts';
import { getClinicTimeZone } from '../services/settings.ts';
import {
  createAppointment,
  listAppointments,
  updateAppointmentStatus,
} from '../services/appointments.ts';
import {
  normalizePhone,
  validateAppointmentCode,
  validateDateOnly,
  validateIntInRange,
  validateIsoDateTime,
  validateName,
} from '../validation.ts';

export interface AppointmentsRouteOptions {
  db: Db;
  config: AppConfig;
}

function parseId(raw: string | undefined): number {
  if (!raw || !/^\d+$/.test(raw)) throw new AppError(404, 'NOT_FOUND', 'Appointment not found');
  return Number(raw);
}

export function registerAppointmentsRoutes(
  app: FastifyInstance,
  { db, config }: AppointmentsRouteOptions,
): void {
  const auth = requireAuth(db, config);
  const frontDesk = requireRole('receptionist', 'admin');

  app.get('/api/appointments', { preHandler: [auth] }, async (request) => {
    const query = (request.query ?? {}) as Record<string, unknown>;
    const from =
      typeof query.from === 'string' && query.from !== ''
        ? validateDateOnly(query.from, 'from')
        : null;
    const to =
      typeof query.to === 'string' && query.to !== '' ? validateDateOnly(query.to, 'to') : null;
    return {
      appointments: listAppointments(
        db,
        { from, to },
        { clinicTz: getClinicTimeZone(db, config.clinicTz) },
      ),
    };
  });

  app.post(
    '/api/appointments',
    { preHandler: [auth, frontDesk] },
    async (request, reply) => {
      const body = (request.body ?? {}) as Record<string, unknown>;
      const code =
        body.code === undefined || body.code === null || body.code === ''
          ? null
          : validateAppointmentCode(body.code);
      const scheduledAt = validateIsoDateTime(body.scheduledAt, 'scheduledAt');
      const phone = normalizePhone(body.phone);
      const petName = validateName(body.petName, 'petName');
      const ownerName = validateName(body.ownerName, 'ownerName');
      const visitReasonId = validateIntInRange(body.visitReasonId, 'visitReasonId', 1, 1_000_000);
      const appointment = createAppointment(
        db,
        app.hub,
        { code, scheduledAt, phone, petName, ownerName, visitReasonId },
        request.user!,
      );
      return reply.status(201).send({ appointment });
    },
  );

  app.patch(
    '/api/appointments/:id',
    { preHandler: [auth, frontDesk] },
    async (request) => {
      const params = request.params as { id?: string };
      const id = parseId(params.id);
      const body = (request.body ?? {}) as Record<string, unknown>;
      if (body.status !== 'no_show' && body.status !== 'cancelled') {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid input', [
          { field: 'status', message: "must be 'no_show' or 'cancelled'" },
        ]);
      }
      const appointment = updateAppointmentStatus(db, app.hub, id, body.status, request.user!);
      return { appointment };
    },
  );
}
