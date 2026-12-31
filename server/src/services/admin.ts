import type { Db } from '../db.ts';
import { inTransaction } from '../db.ts';
import { AppError } from '../errors.ts';
import { nowIso } from '../time.ts';
import {
  validateName,
  validatePassword,
  validateRole,
  validateUsername,
  type Role,
} from '../validation.ts';
import { writeAudit } from './audit.ts';
import { createUser, hashPassword, type SessionUser } from './auth.ts';
import { bumpRevision } from './revision.ts';
import type { RevisionHub } from './revision-hub.ts';
import { getSetting, setSetting } from './settings.ts';

export interface RoomView {
  id: number;
  name: string;
  type: string | null;
  active: boolean;
  sortOrder: number;
}

export interface RoomPatch {
  name?: string;
  type?: string | null;
  active?: boolean;
  sortOrder?: number;
}

interface RoomRow {
  id: number;
  name: string;
  type: string | null;
  active: number;
  sort_order: number;
}

function toRoom(row: RoomRow): RoomView {
  return {
    id: row.id,
    name: row.name,
    type: row.type,
    active: row.active === 1,
    sortOrder: row.sort_order,
  };
}

export function listRooms(db: Db): RoomView[] {
  const rows = db
    .prepare('SELECT id, name, type, active, sort_order FROM rooms ORDER BY sort_order ASC, id ASC')
    .all() as unknown as RoomRow[];
  return rows.map(toRoom);
}

function getRoom(db: Db, id: number): RoomView {
  const row = db
    .prepare('SELECT id, name, type, active, sort_order FROM rooms WHERE id = ?')
    .get(id) as RoomRow | undefined;
  if (!row) throw new AppError(404, 'NOT_FOUND', 'Room not found');
  return toRoom(row);
}

function isUniqueNameError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : '';
  return message.includes('UNIQUE') && message.includes('.name');
}

export function createRoom(
  db: Db,
  hub: RevisionHub,
  input: { name: string; type: string | null; sortOrder: number },
  actor: SessionUser,
  opts: { now?: Date } = {},
): RoomView {
  const timestamp = nowIso(opts.now ?? new Date());
  let id = 0;
  let revision = 0;
  inTransaction(db, () => {
    try {
      id = Number(
        db
          .prepare(
            'INSERT INTO rooms (name, type, active, sort_order, created_at) VALUES (?, ?, 1, ?, ?)',
          )
          .run(input.name, input.type, input.sortOrder, timestamp).lastInsertRowid,
      );
    } catch (err) {
      if (isUniqueNameError(err)) {
        throw new AppError(409, 'DUPLICATE_NAME', 'A room with this name already exists');
      }
      throw err;
    }
    writeAudit(db, {
      actorUserId: actor.id,
      action: 'room_created',
      entityType: 'room',
      entityId: id,
      details: { name: input.name },
      createdAt: timestamp,
    });
    revision = bumpRevision(db);
  });
  hub.broadcast(revision);
  return getRoom(db, id);
}

export function updateRoom(
  db: Db,
  hub: RevisionHub,
  id: number,
  patch: RoomPatch,
  actor: SessionUser,
  opts: { now?: Date } = {},
): RoomView {
  const timestamp = nowIso(opts.now ?? new Date());
  let revision = 0;
  inTransaction(db, () => {
    const row = db
      .prepare('SELECT id, name, type, active, sort_order FROM rooms WHERE id = ?')
      .get(id) as RoomRow | undefined;
    if (!row) throw new AppError(404, 'NOT_FOUND', 'Room not found');
    if (patch.active === false && row.active === 1) {
      const count = db.prepare('SELECT COUNT(*) AS n FROM rooms WHERE active = 1').get() as {
        n: number;
      };
      if (count.n <= 1) {
        throw new AppError(409, 'LAST_ROOM', 'Cannot deactivate the last active room/counter');
      }
    }
    const changes: Record<string, string | number | null> = {};
    if (patch.name !== undefined) changes.name = patch.name;
    if (patch.type !== undefined) changes.type = patch.type;
    if (patch.active !== undefined) changes.active = patch.active ? 1 : 0;
    if (patch.sortOrder !== undefined) changes.sort_order = patch.sortOrder;
    if (Object.keys(changes).length > 0) {
      const sql = Object.keys(changes)
        .map((column) => `${column} = ?`)
        .join(', ');
      try {
        db.prepare(`UPDATE rooms SET ${sql} WHERE id = ?`).run(
          ...([...Object.values(changes), id] as Array<string | number | null>),
        );
      } catch (err) {
        if (isUniqueNameError(err)) {
          throw new AppError(409, 'DUPLICATE_NAME', 'A room with this name already exists');
        }
        throw err;
      }
    }
    writeAudit(db, {
      actorUserId: actor.id,
      action: 'room_updated',
      entityType: 'room',
      entityId: id,
      details: { fields: Object.keys(changes) },
      createdAt: timestamp,
    });
    revision = bumpRevision(db);
  });
  hub.broadcast(revision);
  return getRoom(db, id);
}

export interface VisitReasonView {
  id: number;
  name: string;
  prefix: string;
  active: boolean;
  sortOrder: number;
}

export interface VisitReasonPatch {
  name?: string;
  prefix?: string;
  active?: boolean;
  sortOrder?: number;
}

interface VisitReasonRow {
  id: number;
  name: string;
  prefix: string;
  active: number;
  sort_order: number;
}

function toVisitReason(row: VisitReasonRow): VisitReasonView {
  return {
    id: row.id,
    name: row.name,
    prefix: row.prefix,
    active: row.active === 1,
    sortOrder: row.sort_order,
  };
}

function isUniquePrefixError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : '';
  return message.includes('UNIQUE') && message.includes('visit_reasons.prefix');
}

function deriveVisitReasonPrefix(db: Db, name: string): string {
  const base = name.toUpperCase().replace(/[^A-Z0-9]/g, '') || 'R';
  const lead = /^[A-Z]/.test(base) ? base[0]! : 'R';
  const rest = /^[A-Z]/.test(base) ? base.slice(1) : base;
  const candidates = [lead, `${lead}${rest.slice(0, 1)}`, `${lead}${rest.slice(0, 2)}`];
  for (let n = 2; n < 100; n += 1) candidates.push(`${lead}${n}`.slice(0, 3));
  for (const candidate of candidates) {
    if (!candidate) continue;
    const exists = db.prepare('SELECT 1 FROM visit_reasons WHERE prefix = ?').get(candidate);
    if (!exists) return candidate;
  }
  throw new AppError(500, 'INTERNAL_ERROR', 'Could not generate a unique visit reason prefix');
}

export function listVisitReasons(db: Db): VisitReasonView[] {
  const rows = db
    .prepare(
      'SELECT id, name, prefix, active, sort_order FROM visit_reasons ORDER BY sort_order ASC, id ASC',
    )
    .all() as unknown as VisitReasonRow[];
  return rows.map(toVisitReason);
}

function getVisitReason(db: Db, id: number): VisitReasonView {
  const row = db
    .prepare('SELECT id, name, prefix, active, sort_order FROM visit_reasons WHERE id = ?')
    .get(id) as VisitReasonRow | undefined;
  if (!row) throw new AppError(404, 'NOT_FOUND', 'Visit reason not found');
  return toVisitReason(row);
}

export function createVisitReason(
  db: Db,
  hub: RevisionHub,
  input: { name: string; prefix?: string | null; sortOrder: number },
  actor: SessionUser,
  opts: { now?: Date } = {},
): VisitReasonView {
  const timestamp = nowIso(opts.now ?? new Date());
  let id = 0;
  let revision = 0;
  inTransaction(db, () => {
    const prefix = input.prefix ?? deriveVisitReasonPrefix(db, input.name);
    try {
      id = Number(
        db
          .prepare(
            'INSERT INTO visit_reasons (name, prefix, active, sort_order, created_at) VALUES (?, ?, 1, ?, ?)',
          )
          .run(input.name, prefix, input.sortOrder, timestamp).lastInsertRowid,
      );
    } catch (err) {
      if (isUniquePrefixError(err)) {
        throw new AppError(409, 'DUPLICATE_PREFIX', 'A visit reason with this prefix already exists');
      }
      if (isUniqueNameError(err)) {
        throw new AppError(409, 'DUPLICATE_NAME', 'A visit reason with this name already exists');
      }
      throw err;
    }
    writeAudit(db, {
      actorUserId: actor.id,
      action: 'visit_reason_created',
      entityType: 'visit_reason',
      entityId: id,
      details: { name: input.name, prefix },
      createdAt: timestamp,
    });
    revision = bumpRevision(db);
  });
  hub.broadcast(revision);
  return getVisitReason(db, id);
}

export function updateVisitReason(
  db: Db,
  hub: RevisionHub,
  id: number,
  patch: VisitReasonPatch,
  actor: SessionUser,
  opts: { now?: Date } = {},
): VisitReasonView {
  const timestamp = nowIso(opts.now ?? new Date());
  let revision = 0;
  inTransaction(db, () => {
    const row = db
      .prepare('SELECT id, name, prefix, active, sort_order FROM visit_reasons WHERE id = ?')
      .get(id) as VisitReasonRow | undefined;
    if (!row) throw new AppError(404, 'NOT_FOUND', 'Visit reason not found');
    if (patch.active === false && row.active === 1) {
      const count = db
        .prepare('SELECT COUNT(*) AS n FROM visit_reasons WHERE active = 1')
        .get() as { n: number };
      if (count.n <= 1) {
        throw new AppError(409, 'LAST_REASON', 'Cannot deactivate the last active visit reason');
      }
    }
    const changes: Record<string, string | number> = {};
    if (patch.name !== undefined) changes.name = patch.name;
    if (patch.prefix !== undefined) changes.prefix = patch.prefix;
    if (patch.active !== undefined) changes.active = patch.active ? 1 : 0;
    if (patch.sortOrder !== undefined) changes.sort_order = patch.sortOrder;
    if (Object.keys(changes).length > 0) {
      const sql = Object.keys(changes)
        .map((column) => `${column} = ?`)
        .join(', ');
      try {
        db.prepare(`UPDATE visit_reasons SET ${sql} WHERE id = ?`).run(
          ...([...Object.values(changes), id] as Array<string | number>),
        );
      } catch (err) {
        if (isUniquePrefixError(err)) {
          throw new AppError(409, 'DUPLICATE_PREFIX', 'A visit reason with this prefix already exists');
        }
        if (isUniqueNameError(err)) {
          throw new AppError(409, 'DUPLICATE_NAME', 'A visit reason with this name already exists');
        }
        throw err;
      }
    }
    writeAudit(db, {
      actorUserId: actor.id,
      action: 'visit_reason_updated',
      entityType: 'visit_reason',
      entityId: id,
      details: { fields: Object.keys(changes) },
      createdAt: timestamp,
    });
    revision = bumpRevision(db);
  });
  hub.broadcast(revision);
  return getVisitReason(db, id);
}

export interface UserView {
  id: number;
  username: string;
  displayName: string;
  role: Role;
  active: boolean;
  createdAt: string;
}

export interface UserPatch {
  displayName?: string;
  role?: Role;
  active?: boolean;
  password?: string;
}

interface UserRow {
  id: number;
  username: string;
  display_name: string;
  role: Role;
  active: number;
  created_at: string;
}

function toUserView(row: UserRow): UserView {
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    role: row.role,
    active: row.active === 1,
    createdAt: row.created_at,
  };
}

export function listUsers(db: Db): UserView[] {
  const rows = db
    .prepare('SELECT id, username, display_name, role, active, created_at FROM users ORDER BY id ASC')
    .all() as unknown as UserRow[];
  return rows.map(toUserView);
}

function getUser(db: Db, id: number): UserView {
  const row = db
    .prepare('SELECT id, username, display_name, role, active, created_at FROM users WHERE id = ?')
    .get(id) as UserRow | undefined;
  if (!row) throw new AppError(404, 'NOT_FOUND', 'User not found');
  return toUserView(row);
}

export function createStaffUser(
  db: Db,
  hub: RevisionHub,
  input: { username: string; displayName: string; role: string; password: string },
  actor: SessionUser,
  opts: { now?: Date } = {},
): UserView {
  const timestamp = nowIso(opts.now ?? new Date());
  const username = validateUsername(input.username);
  const displayName = validateName(input.displayName, 'displayName');
  const role = validateRole(input.role);
  const password = validatePassword(input.password);
  let id = 0;
  let revision = 0;
  inTransaction(db, () => {
    const created = createUser(db, { username, displayName, role, password });
    id = created.id;
    writeAudit(db, {
      actorUserId: actor.id,
      action: 'user_created',
      entityType: 'user',
      entityId: id,
      details: { username, role },
      createdAt: timestamp,
    });
    revision = bumpRevision(db);
  });
  hub.broadcast(revision);
  return getUser(db, id);
}

export function updateUser(
  db: Db,
  hub: RevisionHub,
  id: number,
  patch: UserPatch,
  actor: SessionUser,
  opts: { now?: Date } = {},
): UserView {
  const timestamp = nowIso(opts.now ?? new Date());
  let revision = 0;
  inTransaction(db, () => {
    const row = db
      .prepare('SELECT id, username, display_name, role, active, created_at FROM users WHERE id = ?')
      .get(id) as UserRow | undefined;
    if (!row) throw new AppError(404, 'NOT_FOUND', 'User not found');
    const newActive = patch.active ?? row.active === 1;
    const newRole = patch.role ?? row.role;
    if (row.active === 1 && row.role === 'admin' && (newActive === false || newRole !== 'admin')) {
      const count = db
        .prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND active = 1")
        .get() as { n: number };
      if (count.n <= 1) {
        throw new AppError(
          409,
          'LAST_ADMIN',
          'Cannot deactivate or demote the last active administrator',
        );
      }
    }
    const sets: Record<string, string | number> = {};
    if (patch.displayName !== undefined) sets.display_name = patch.displayName;
    if (patch.role !== undefined) sets.role = patch.role;
    if (patch.active !== undefined) sets.active = patch.active ? 1 : 0;
    if (patch.password !== undefined) sets.password_hash = hashPassword(patch.password);
    if (Object.keys(sets).length > 0) {
      const sql = Object.keys(sets)
        .map((column) => `${column} = ?`)
        .join(', ');
      db.prepare(`UPDATE users SET ${sql} WHERE id = ?`).run(
        ...([...Object.values(sets), id] as Array<string | number>),
      );
    }
    writeAudit(db, {
      actorUserId: actor.id,
      action: 'user_updated',
      entityType: 'user',
      entityId: id,
      details: {
        fields: Object.keys(sets).map((column) => (column === 'password_hash' ? 'password' : column)),
      },
      createdAt: timestamp,
    });
    revision = bumpRevision(db);
  });
  hub.broadcast(revision);
  return getUser(db, id);
}

export const SETTING_KEYS = [
  'clinic_timezone',
  'operating_hours_open',
  'operating_hours_close',
  'appointments_before_walkins',
  'announcements_enabled',
] as const;

export type SettingKey = (typeof SETTING_KEYS)[number];
export type AdminSettings = Record<SettingKey, string>;

const DEFAULT_SETTINGS: AdminSettings = {
  clinic_timezone: 'UTC',
  operating_hours_open: '08:00',
  operating_hours_close: '18:00',
  appointments_before_walkins: 'true',
  announcements_enabled: 'true',
};

export function getAdminSettings(db: Db): AdminSettings {
  const settings = {} as AdminSettings;
  for (const key of SETTING_KEYS) {
    settings[key] = getSetting(db, key) ?? DEFAULT_SETTINGS[key];
  }
  return settings;
}

function failSetting(key: SettingKey, message: string): never {
  throw new AppError(400, 'VALIDATION_ERROR', 'Invalid input', [{ field: key, message }]);
}

function normalizeSetting(key: string, value: unknown): { key: SettingKey; value: string } {
  if (!(SETTING_KEYS as readonly string[]).includes(key)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid input', [
      { field: 'settings', message: `unknown setting: ${key}` },
    ]);
  }
  const settingKey = key as SettingKey;
  if (settingKey === 'clinic_timezone') {
    if (typeof value !== 'string' || value.trim() === '') {
      failSetting(settingKey, 'must be an IANA timezone');
    }
    const tz = (value as string).trim();
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: tz });
    } catch {
      failSetting(settingKey, 'must be an IANA timezone');
    }
    return { key: settingKey, value: tz };
  }
  if (settingKey === 'operating_hours_open' || settingKey === 'operating_hours_close') {
    if (typeof value !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) {
      failSetting(settingKey, 'must be a time in HH:MM format');
    }
    return { key: settingKey, value: value as string };
  }
  if (value === true || value === 'true') return { key: settingKey, value: 'true' };
  if (value === false || value === 'false') return { key: settingKey, value: 'false' };
  return failSetting(settingKey, "must be 'true' or 'false'");
}

export function updateSettings(
  db: Db,
  hub: RevisionHub,
  rawSettings: unknown,
  actor: SessionUser,
  opts: { now?: Date } = {},
): AdminSettings {
  if (typeof rawSettings !== 'object' || rawSettings === null || Array.isArray(rawSettings)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid input', [
      { field: 'settings', message: 'must be an object' },
    ]);
  }
  const entries = Object.entries(rawSettings as Record<string, unknown>).map(([key, value]) =>
    normalizeSetting(key, value),
  );
  const timestamp = nowIso(opts.now ?? new Date());
  let revision = 0;
  inTransaction(db, () => {
    for (const entry of entries) setSetting(db, entry.key, entry.value);
    writeAudit(db, {
      actorUserId: actor.id,
      action: 'settings_updated',
      entityType: 'setting',
      entityId: null,
      details: { values: Object.fromEntries(entries.map((e) => [e.key, e.value])) },
      createdAt: timestamp,
    });
    revision = bumpRevision(db);
  });
  hub.broadcast(revision);
  return getAdminSettings(db);
}
