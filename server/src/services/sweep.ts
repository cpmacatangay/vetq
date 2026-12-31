import type { Db } from '../db.ts';
import { inTransaction } from '../db.ts';
import { clinicDateString } from '../time.ts';
import { writeAudit } from './audit.ts';
import { bumpRevision } from './revision.ts';
import type { RevisionHub } from './revision-hub.ts';

export interface SweepOptions {
  now?: Date;
  clinicTz?: string;
  hub?: RevisionHub;
}

export interface SweepResult {
  archived: number;
  requestsPruned: number;
}

const UNFINISHED_STATUSES = ['waiting', 'called', 'in_service', 'on_hold'] as const;

export function runSweep(db: Db, opts: SweepOptions = {}): SweepResult {
  const now = opts.now ?? new Date();
  const clinicTz = opts.clinicTz ?? 'UTC';
  const today = clinicDateString(now, clinicTz);
  const timestamp = now.toISOString();
  const cutoff = new Date(now.getTime() - 24 * 3600 * 1000).toISOString();

  let archived = 0;
  let requestsPruned = 0;
  let revision = 0;

  inTransaction(db, () => {
    const rows = db
      .prepare(
        `SELECT id, status FROM tickets
         WHERE day < ? AND archived_at IS NULL
           AND status IN (${UNFINISHED_STATUSES.map(() => '?').join(', ')})`,
      )
      .all(today, ...UNFINISHED_STATUSES) as Array<{ id: number; status: string }>;
    if (rows.length > 0) {
      const update = db.prepare('UPDATE tickets SET archived_at = ?, updated_at = ? WHERE id = ?');
      const event = db.prepare(
        `INSERT INTO ticket_events (ticket_id, action, from_status, to_status, room_id, actor_user_id, note, created_at)
         VALUES (?, 'archived', ?, ?, NULL, NULL, NULL, ?)`,
      );
      for (const row of rows) {
        update.run(timestamp, timestamp, row.id);
        event.run(row.id, row.status, row.status, timestamp);
        archived += 1;
      }
      writeAudit(db, {
        actorUserId: null,
        action: 'tickets_archived',
        entityType: 'ticket',
        entityId: null,
        details: { archived, day: today },
        createdAt: timestamp,
      });
      revision = bumpRevision(db);
    }
    const prune = db.prepare('DELETE FROM kiosk_requests WHERE created_at < ?').run(cutoff);
    requestsPruned = Number(prune.changes);
  });

  if (opts.hub && archived > 0) opts.hub.broadcast(revision);
  return { archived, requestsPruned };
}
