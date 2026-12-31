import type { Db } from '../db.ts';
import { inTransaction } from '../db.ts';
import { AppError } from '../errors.ts';
import { nowIso } from '../time.ts';
import { writeAudit } from './audit.ts';
import type { SessionUser } from './auth.ts';
import { bumpRevision } from './revision.ts';
import type { RevisionHub } from './revision-hub.ts';

export function deleteTicketHistory(
  db: Db,
  hub: RevisionHub,
  ticketId: number,
  actor: SessionUser,
  opts: { now?: Date } = {},
): { deleted: number } {
  const timestamp = nowIso(opts.now ?? new Date());
  let revision = 0;
  inTransaction(db, () => {
    const row = db
      .prepare('SELECT id, code, day, pet_name FROM tickets WHERE id = ?')
      .get(ticketId) as { id: number; code: string; day: string; pet_name: string } | undefined;
    if (!row) throw new AppError(404, 'NOT_FOUND', 'Ticket not found');
    db.prepare('UPDATE appointments SET ticket_id = NULL WHERE ticket_id = ?').run(ticketId);
    db.prepare('DELETE FROM ticket_events WHERE ticket_id = ?').run(ticketId);
    db.prepare('DELETE FROM tickets WHERE id = ?').run(ticketId);
    writeAudit(db, {
      actorUserId: actor.id,
      action: 'tickets_deleted',
      entityType: 'ticket',
      entityId: ticketId,
      details: {
        ticketId,
        number: row.code,
        day: row.day,
        petName: row.pet_name,
        source: 'single',
      },
      createdAt: timestamp,
    });
    revision = bumpRevision(db);
  });
  hub.broadcast(revision);
  return { deleted: 1 };
}

export function purgeTicketsBefore(
  db: Db,
  hub: RevisionHub,
  beforeDate: string,
  actor: SessionUser,
  opts: { now?: Date } = {},
): { deleted: number } {
  const timestamp = nowIso(opts.now ?? new Date());
  let deleted = 0;
  let revision = 0;
  inTransaction(db, () => {
    const count = db.prepare('SELECT COUNT(*) AS n FROM tickets WHERE day < ?').get(beforeDate) as {
      n: number;
    };
    deleted = count.n;
    if (deleted > 0) {
      db.prepare(
        'UPDATE appointments SET ticket_id = NULL WHERE ticket_id IN (SELECT id FROM tickets WHERE day < ?)',
      ).run(beforeDate);
      db.prepare(
        'DELETE FROM ticket_events WHERE ticket_id IN (SELECT id FROM tickets WHERE day < ?)',
      ).run(beforeDate);
      db.prepare('DELETE FROM tickets WHERE day < ?').run(beforeDate);
    }
    writeAudit(db, {
      actorUserId: actor.id,
      action: 'tickets_deleted',
      entityType: 'ticket',
      entityId: null,
      details: { purgedBefore: beforeDate, deleted },
      createdAt: timestamp,
    });
    revision = bumpRevision(db);
  });
  hub.broadcast(revision);
  return { deleted };
}
