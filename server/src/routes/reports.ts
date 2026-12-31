import type { FastifyInstance } from 'fastify';
import type { AppConfig } from '../config.ts';
import type { Db } from '../db.ts';
import { AppError } from '../errors.ts';
import { requireAuth } from '../middleware/auth.ts';
import { getClinicTimeZone } from '../services/settings.ts';
import { exportTicketsCsv, getDailySummary, getRangeSummary } from '../services/reports.ts';
import { clinicDateString } from '../time.ts';
import { validateDateOnly } from '../validation.ts';

export interface ReportsRouteOptions {
  db: Db;
  config: AppConfig;
}

export function registerReportsRoutes(
  app: FastifyInstance,
  { db, config }: ReportsRouteOptions,
): void {
  const auth = requireAuth(db, config);
  const clinicTz = () => getClinicTimeZone(db, config.clinicTz);

  const parseRange = (queryUnknown: unknown): { from: string; to: string } => {
    const query = (queryUnknown ?? {}) as Record<string, unknown>;
    const today = clinicDateString(new Date(), clinicTz());
    const from =
      typeof query.from === 'string' && query.from !== ''
        ? validateDateOnly(query.from, 'from')
        : today;
    const to =
      typeof query.to === 'string' && query.to !== '' ? validateDateOnly(query.to, 'to') : today;
    if (from > to) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid input', [
        { field: 'from', message: 'from must be on or before to' },
      ]);
    }
    return { from, to };
  };

  app.get('/api/reports/daily', { preHandler: [auth] }, async (request) => {
    const query = (request.query ?? {}) as Record<string, unknown>;
    const date =
      typeof query.date === 'string' && query.date !== ''
        ? validateDateOnly(query.date, 'date')
        : clinicDateString(new Date(), clinicTz());
    return getDailySummary(db, date, { clinicTz: clinicTz() });
  });

  app.get('/api/reports/summary', { preHandler: [auth] }, async (request) => {
    const { from, to } = parseRange(request.query);
    return getRangeSummary(db, from, to, { clinicTz: clinicTz() });
  });

  app.get('/api/reports/export.csv', { preHandler: [auth] }, async (request, reply) => {
    const { from, to } = parseRange(request.query);
    const csv = exportTicketsCsv(db, from, to);
    reply.header('Content-Type', 'text/csv; charset=utf-8');
    reply.header('Content-Disposition', `attachment; filename="vetq-tickets-${from}-${to}.csv"`);
    return reply.send(csv);
  });
}
