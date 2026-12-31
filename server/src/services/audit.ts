import type { Db } from '../db.ts';
import { clinicDateString, nowIso } from '../time.ts';

export interface AuditEntry {
  actorUserId?: number | null;
  action: string;
  entityType: string;
  entityId?: string | number | null;
  details?: unknown;
  createdAt?: string;
}

export function writeAudit(db: Db, entry: AuditEntry): void {
  db.prepare(
    `INSERT INTO audit_log (actor_user_id, action, entity_type, entity_id, details, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(
    entry.actorUserId ?? null,
    entry.action,
    entry.entityType,
    entry.entityId === undefined || entry.entityId === null ? null : String(entry.entityId),
    entry.details === undefined ? null : JSON.stringify(entry.details),
    entry.createdAt ?? nowIso(),
  );
}

export interface AuditLogEntry {
  id: number;
  actorName: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  details: unknown;
  createdAt: string;
}

export interface AuditLogFilters {
  from?: string | null;
  to?: string | null;
  actorId?: number | null;
  action?: string | null;
  limit?: number;
  offset?: number;
}

function parseDetails(raw: string | null): unknown {
  if (raw === null) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

export function listAuditLog(
  db: Db,
  filters: AuditLogFilters,
  opts: { clinicTz?: string } = {},
): { entries: AuditLogEntry[]; total: number } {
  const clinicTz = opts.clinicTz ?? 'UTC';
  let sql = `SELECT a.id, a.action, a.entity_type, a.entity_id, a.details, a.created_at,
                    u.display_name AS actor_name
             FROM audit_log a LEFT JOIN users u ON u.id = a.actor_user_id`;
  const where: string[] = [];
  const params: Array<string | number> = [];
  if (filters.action) {
    where.push('a.action = ?');
    params.push(filters.action);
  }
  if (filters.actorId !== undefined && filters.actorId !== null) {
    where.push('a.actor_user_id = ?');
    params.push(filters.actorId);
  }
  if (where.length > 0) sql += ` WHERE ${where.join(' AND ')}`;
  sql += ' ORDER BY a.created_at DESC, a.id DESC';
  const rows = db.prepare(sql).all(...params) as Array<{
    id: number;
    action: string;
    entity_type: string;
    entity_id: string | null;
    details: string | null;
    created_at: string;
    actor_name: string | null;
  }>;

  let entries: AuditLogEntry[] = rows.map((row) => ({
    id: row.id,
    actorName: row.actor_name,
    action: row.action,
    entityType: row.entity_type,
    entityId: row.entity_id,
    details: parseDetails(row.details),
    createdAt: row.created_at,
  }));

  if (filters.from || filters.to) {
    entries = entries.filter((entry) => {
      const localDay = clinicDateString(new Date(entry.createdAt), clinicTz);
      if (filters.from && localDay < filters.from) return false;
      if (filters.to && localDay > filters.to) return false;
      return true;
    });
  }
  const total = entries.length;
  const offset = filters.offset ?? 0;
  const limit = filters.limit ?? 50;
  return { entries: entries.slice(offset, offset + limit), total };
}
