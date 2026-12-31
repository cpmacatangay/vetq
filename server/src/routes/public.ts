import type { FastifyInstance } from 'fastify';
import type { AppConfig } from '../config.ts';
import type { Db } from '../db.ts';
import { AppError } from '../errors.ts';
import { clinicDateString, nowIso } from '../time.ts';
import { getRevision } from '../services/revision.ts';
import { getBooleanSetting, getClinicTimeZone } from '../services/settings.ts';
import { appointmentsBeforeWalkins, listWaitingOrdered } from '../services/tickets.ts';
import type { AnnouncementSynthesizer } from '../services/tts.ts';

export interface PublicRouteOptions {
  db: Db;
  config: AppConfig;
  tts?: AnnouncementSynthesizer | null;
}

export function registerPublicRoutes(
  app: FastifyInstance,
  { db, config, tts }: PublicRouteOptions,
): void {
  app.get('/api/clinic/timezone', async () => ({
    timezone: getClinicTimeZone(db, config.clinicTz),
  }));

  app.get('/api/public/board', async () => {
    const today = clinicDateString(new Date(), getClinicTimeZone(db, config.clinicTz));
    const calledRows = db
      .prepare(
        `SELECT t.code AS number, t.pet_name, r.name AS room_name, t.called_at
         FROM tickets t
         LEFT JOIN rooms r ON r.id = t.room_id
         WHERE t.status IN ('called', 'in_service') AND t.archived_at IS NULL AND t.day = ?
         ORDER BY t.called_at DESC, t.id DESC
         LIMIT 5`,
      )
      .all(today) as Array<{
      number: string;
      pet_name: string;
      room_name: string | null;
      called_at: string | null;
    }>;

    const next = listWaitingOrdered(
      db,
      appointmentsBeforeWalkins(db),
      today,
    )
      .slice(0, 5)
      .map((ticket) => ({ number: ticket.code, petName: ticket.pet_name }));

    return {
      revision: getRevision(db),
      announcementsEnabled: getBooleanSetting(db, 'announcements_enabled', true),
      called: calledRows.map((row) => ({
        number: row.number,
        petName: row.pet_name,
        roomName: row.room_name ?? '',
        calledAt: row.called_at ?? '',
      })),
      next,
      updatedAt: nowIso(),
    };
  });

  app.get('/api/public/announcements/:number', async (request, reply) => {
    const params = request.params as { number?: string };
    const raw = params.number ?? '';
    if (!/^[A-Za-z0-9]{2,10}$/.test(raw)) {
      throw new AppError(404, 'TICKET_NOT_FOUND', 'Ticket not found');
    }
    if (!tts) {
      throw new AppError(503, 'TTS_UNAVAILABLE', 'Announcement audio is not available');
    }
    const today = clinicDateString(new Date(), getClinicTimeZone(db, config.clinicTz));
    const row = db
      .prepare(
        `SELECT t.code, r.name AS room_name
         FROM tickets t
         LEFT JOIN rooms r ON r.id = t.room_id
         WHERE t.day = ? AND t.code = ? AND t.status IN ('called', 'in_service') AND t.archived_at IS NULL`,
      )
      .get(today, raw.toUpperCase()) as { code: string; room_name: string | null } | undefined;
    if (!row) {
      throw new AppError(404, 'TICKET_NOT_FOUND', 'Ticket not found');
    }
    const text = row.room_name ? `Ticket ${row.code}, ${row.room_name}` : `Ticket ${row.code}`;
    const wav = await tts.synthesize(text);
    if (!wav) {
      throw new AppError(503, 'TTS_UNAVAILABLE', 'Announcement audio is not available');
    }
    reply.header('Content-Type', 'audio/wav');
    reply.header('Content-Length', String(wav.length));
    reply.header('Cache-Control', 'no-store');
    return reply.send(wav);
  });
}
