import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { inTransaction, migrate, openDb } from '../../src/db.ts';

describe('database bootstrap', () => {
  it('applies migrations once and seeds defaults', () => {
    const db = openDb(':memory:');
    expect(migrate(db, { clinicTz: 'Asia/Manila' })).toBe(4);
    expect(migrate(db, { clinicTz: 'Asia/Manila' })).toBe(0);

    const rooms = db.prepare('SELECT name, active FROM rooms').all() as Array<{
      name: string;
      active: number;
    }>;
    expect(rooms).toEqual([{ name: 'Room 1', active: 1 }]);

    const reasons = db.prepare('SELECT name, prefix FROM visit_reasons ORDER BY sort_order').all() as Array<{
      name: string;
      prefix: string;
    }>;
    expect(reasons.map((r) => r.name)).toEqual([
      'Consultation',
      'Vaccination',
      'Grooming',
      'Check-up',
      'Other',
    ]);
    expect(reasons.map((r) => r.prefix)).toEqual(['C', 'V', 'G', 'K', 'O']);

    const settings = Object.fromEntries(
      (db.prepare('SELECT key, value FROM clinic_settings').all() as Array<{
        key: string;
        value: string;
      }>).map((r) => [r.key, r.value]),
    );
    expect(settings.clinic_timezone).toBe('Asia/Manila');
    expect(settings.operating_hours_open).toBe('08:00');
    expect(settings.operating_hours_close).toBe('18:00');
    expect(settings.appointments_before_walkins).toBe('true');
    expect(settings.announcements_enabled).toBe('true');

    const meta = db.prepare("SELECT value FROM meta WHERE key = 'revision'").get() as {
      value: string;
    };
    expect(meta.value).toBe('0');
    db.close();
  });

  it('defaults clinic_timezone when migrate is called without options', () => {
    const db = openDb(':memory:');
    migrate(db);
    const row = db.prepare("SELECT value FROM clinic_settings WHERE key = 'clinic_timezone'").get() as {
      value: string;
    };
    expect(row.value.length).toBeGreaterThan(0);
    db.close();
  });

  it('uses WAL journal mode for file databases', () => {
    const dir = mkdtempSync(join(tmpdir(), 'vetq-db-'));
    const db = openDb(join(dir, 'vetq.db'));
    const row = db.prepare('PRAGMA journal_mode').get() as { journal_mode: string };
    expect(row.journal_mode).toBe('wal');
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });

  it('rolls back transactions on error', () => {
    const db = openDb(':memory:');
    migrate(db);
    expect(() =>
      inTransaction(db, () => {
        db.prepare(
          "INSERT INTO rooms (name, active, sort_order, created_at) VALUES ('X', 1, 0, 'now')",
        ).run();
        throw new Error('boom');
      }),
    ).toThrow('boom');
    const row = db.prepare("SELECT COUNT(*) AS n FROM rooms WHERE name = 'X'").get() as {
      n: number;
    };
    expect(row.n).toBe(0);

    inTransaction(db, () => {
      db.prepare(
        "INSERT INTO rooms (name, active, sort_order, created_at) VALUES ('Y', 1, 0, 'now')",
      ).run();
    });
    const committed = db.prepare("SELECT COUNT(*) AS n FROM rooms WHERE name = 'Y'").get() as {
      n: number;
    };
    expect(committed.n).toBe(1);
    db.close();
  });

  it('contains the append-only audit triggers and ticket schema', () => {
    const db = openDb(':memory:');
    migrate(db);
    const names = (
      db.prepare("SELECT name FROM sqlite_master WHERE type IN ('table','trigger')").all() as Array<{
        name: string;
      }>
    ).map((r) => r.name);
    for (const expected of [
      'users',
      'sessions',
      'rooms',
      'visit_reasons',
      'clinic_settings',
      'meta',
      'appointments',
      'tickets',
      'kiosk_requests',
      'ticket_counter',
      'ticket_prefix_counter',
      'ticket_events',
      'audit_log',
      'audit_log_no_update',
      'audit_log_no_delete',
    ]) {
      expect(names).toContain(expected);
    }
    db.close();
  });
});
