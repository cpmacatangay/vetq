import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import type { Db } from '../db.ts';
import { AppError } from '../errors.ts';
import { nowIso } from '../time.ts';
import {
  validateName,
  validatePassword,
  validateRole,
  validateUsername,
  type Role,
} from '../validation.ts';

export interface SessionUser {
  id: number;
  username: string;
  displayName: string;
  role: Role;
}

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_LENGTH = 64;
const SESSION_TTL_HOURS = 12;

export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, KEY_LENGTH, { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P });
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt.toString('base64')}$${hash.toString('base64')}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const N = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  const salt = Buffer.from(parts[4]!, 'base64');
  const expected = Buffer.from(parts[5]!, 'base64');
  try {
    const actual = scryptSync(password, salt, expected.length, { N, r, p });
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function createUser(
  db: Db,
  input: { username: string; displayName: string; role: string; password: string },
): SessionUser {
  const username = validateUsername(input.username);
  const displayName = validateName(input.displayName, 'displayName');
  const role = validateRole(input.role);
  const password = validatePassword(input.password);
  try {
    const result = db
      .prepare(
        `INSERT INTO users (username, display_name, role, password_hash, active, created_at)
         VALUES (?, ?, ?, ?, 1, ?)`,
      )
      .run(username, displayName, role, hashPassword(password), nowIso());
    return { id: Number(result.lastInsertRowid), username, displayName, role };
  } catch (err) {
    const message = err instanceof Error ? err.message : '';
    if (message.includes('UNIQUE') && message.includes('users.username')) {
      throw new AppError(409, 'DUPLICATE_USERNAME', 'Username already exists');
    }
    throw err;
  }
}

export interface UserRecord {
  user: SessionUser;
  passwordHash: string;
  active: boolean;
}

export function findUserByUsername(db: Db, username: string): UserRecord | null {
  const row = db
    .prepare(
      'SELECT id, username, display_name, role, password_hash, active FROM users WHERE username = ?',
    )
    .get(username.trim().toLowerCase()) as
    | {
        id: number;
        username: string;
        display_name: string;
        role: Role;
        password_hash: string;
        active: number;
      }
    | undefined;
  if (!row) return null;
  return {
    user: { id: row.id, username: row.username, displayName: row.display_name, role: row.role },
    passwordHash: row.password_hash,
    active: row.active === 1,
  };
}

export function createSession(
  db: Db,
  userId: number,
  now: Date = new Date(),
  ttlHours: number = SESSION_TTL_HOURS,
): { token: string; expiresAt: string } {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(now.getTime() + ttlHours * 3600 * 1000).toISOString();
  db.prepare(
    'INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)',
  ).run(sha256(token), userId, now.toISOString(), expiresAt);
  return { token, expiresAt };
}

export function deleteSession(db: Db, token: string): void {
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(token));
}

export function authenticateSession(
  db: Db,
  token: string | undefined,
  now: Date = new Date(),
  ttlHours: number = SESSION_TTL_HOURS,
): SessionUser | null {
  if (!token) return null;
  const tokenHash = sha256(token);
  const row = db
    .prepare(
      `SELECT s.expires_at, u.id, u.username, u.display_name, u.role, u.active
       FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`,
    )
    .get(tokenHash) as
    | {
        expires_at: string;
        id: number;
        username: string;
        display_name: string;
        role: Role;
        active: number;
      }
    | undefined;
  if (!row) return null;
  if (row.active !== 1) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    return null;
  }
  if (new Date(row.expires_at).getTime() <= now.getTime()) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    return null;
  }
  const extended = new Date(now.getTime() + ttlHours * 3600 * 1000).toISOString();
  db.prepare('UPDATE sessions SET expires_at = ? WHERE token_hash = ?').run(extended, tokenHash);
  return { id: row.id, username: row.username, displayName: row.display_name, role: row.role };
}

export class LoginThrottle {
  private failures = new Map<string, number[]>();
  private readonly maxFailures: number;
  private readonly windowMs: number;

  constructor(maxFailures = 5, windowMs = 15 * 60 * 1000) {
    this.maxFailures = maxFailures;
    this.windowMs = windowMs;
  }

  private prune(key: string, now: number): number[] {
    const cutoff = now - this.windowMs;
    const list = (this.failures.get(key) ?? []).filter((t) => t > cutoff);
    if (list.length === 0) this.failures.delete(key);
    else this.failures.set(key, list);
    return list;
  }

  isBlocked(key: string, now: number = Date.now()): boolean {
    return this.prune(key, now).length >= this.maxFailures;
  }

  recordFailure(key: string, now: number = Date.now()): void {
    const list = this.prune(key, now);
    list.push(now);
    this.failures.set(key, list);
  }

  reset(key: string): void {
    this.failures.delete(key);
  }
}
