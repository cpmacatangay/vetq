import type { FastifyInstance } from 'fastify';
import type { AppConfig } from '../config.ts';
import type { Db } from '../db.ts';
import { AppError } from '../errors.ts';
import { checkInAppointment } from '../services/appointments.ts';
import { getClinicTimeZone } from '../services/settings.ts';
import {
  createKioskTicket,
  getKioskTicketStatus,
  listActiveVisitReasons,
} from '../services/tickets.ts';
import {
  normalizePhone,
  validateAppointmentCode,
  validateIntInRange,
  validateName,
  validateUuidV4,
} from '../validation.ts';

export interface KioskRouteOptions {
  db: Db;
  config: AppConfig;
}

export function registerKioskRoutes(app: FastifyInstance, { db, config }: KioskRouteOptions): void {
  app.get('/api/kiosk/bootstrap', async () => ({
    clinicName: 'VetQ Clinic',
    visitReasons: listActiveVisitReasons(db),
  }));

  app.post('/api/kiosk/tickets', async (request, reply) => {
    const body = (request.body ?? {}) as Record<string, unknown>;
    const requestId = validateUuidV4(body.requestId);
    const visitReasonId = validateIntInRange(body.visitReasonId, 'visitReasonId', 1, 1_000_000);
    const petName = validateName(body.petName, 'petName');
    const ownerName = validateName(body.ownerName, 'ownerName');

    const { created, ticket } = createKioskTicket(
      db,
      app.hub,
      { requestId, visitReasonId, petName, ownerName },
      { clinicTz: getClinicTimeZone(db, config.clinicTz) },
    );
    return reply.status(created ? 201 : 200).send({ ticket });
  });

  app.post('/api/kiosk/appointments/check-in', async (request, reply) => {
    const body = (request.body ?? {}) as Record<string, unknown>;
    const hasCode = body.code !== undefined && body.code !== null && body.code !== '';
    const hasPhone = body.phone !== undefined && body.phone !== null && body.phone !== '';
    if (hasCode === hasPhone) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid input', [
        { field: 'code', message: 'provide exactly one of code or phone' },
      ]);
    }
    if (hasCode) {
      const code = validateAppointmentCode(body.code);
      const result = checkInAppointment(
        db,
        app.hub,
        { code },
        { clinicTz: getClinicTimeZone(db, config.clinicTz) },
      );
      return reply.status(201).send(result);
    }
    const phone = normalizePhone(body.phone);
    if (!phone) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid input', [
        { field: 'phone', message: 'digits only, 7-15 digits' },
      ]);
    }
    const result = checkInAppointment(db, app.hub, { phone }, { clinicTz: getClinicTimeZone(db, config.clinicTz) });
    return reply.status(201).send(result);
  });

  app.get('/api/kiosk/tickets/:number', async (request) => {
    const params = request.params as { number?: string };
    const raw = params.number ?? '';
    if (!/^[A-Za-z0-9]{2,10}$/.test(raw)) {
      throw new AppError(404, 'TICKET_NOT_FOUND', 'Ticket not found');
    }
    const ticket = getKioskTicketStatus(db, raw, {
      clinicTz: getClinicTimeZone(db, config.clinicTz),
    });
    return { ticket };
  });
}
