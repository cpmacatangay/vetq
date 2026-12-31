import { copyFileSync, existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it } from 'vitest';
import { migrate, openDb, type Db } from '../../src/db.ts';
import { runBackup } from '../../src/services/backup.ts';

const dirs: string[] = [];

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'vetq-backup-'));
  dirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function seed(db: Db): void {
  migrate(db, { clinicTz: 'UTC' });
  db.prepare(
    `INSERT INTO tickets (day, number, code, type, priority, visit_reason, pet_name, owner_name, status, arrival_seq, created_at, updated_at)
     VALUES ('2026-12-30', 1, 'C01', 'walk_in', 'standard', 'Consultation', 'Luna', 'Maria', 'waiting', 1, '2026-12-30T08:00:00.000Z', '2026-12-30T08:00:00.000Z')`,
  ).run();
  db.prepare("UPDATE clinic_settings SET value = 'Asia/Manila' WHERE key = 'clinic_timezone'").run();
}

describe('runBackup', () => {
  it('writes a daily snapshot and replaces the same-day copy', () => {
    const dir = tempDir();
    const dbPath = join(dir, 'vetq.db');
    const backups = join(dir, 'backups');
    const db = openDb(dbPath);
    seed(db);

    const first = runBackup(db, backups, {
      now: new Date('2026-12-30T10:00:00.000Z'),
      clinicTz: 'UTC',
    });
    expect(first).toBe(join(backups, 'vetq-2026-12-30.db'));
    expect(existsSync(first!)).toBe(true);

    db.prepare(
      `INSERT INTO tickets (day, number, code, type, priority, visit_reason, pet_name, owner_name, status, arrival_seq, created_at, updated_at)
       VALUES ('2026-12-30', 2, 'C02', 'walk_in', 'standard', 'Consultation', 'Milo', 'Ana', 'waiting', 2, '2026-12-30T09:00:00.000Z', '2026-12-30T09:00:00.000Z')`,
    ).run();
    const second = runBackup(db, backups, {
      now: new Date('2026-12-30T18:00:00.000Z'),
      clinicTz: 'UTC',
    });
    expect(second).toBe(first);
    expect(readdirSync(backups)).toEqual(['vetq-2026-12-30.db']);

    const snapshot = new DatabaseSync(first!);
    const count = snapshot.prepare('SELECT COUNT(*) AS n FROM tickets').get() as { n: number };
    expect(count.n).toBe(2);
    snapshot.close();
    db.close();
  });

  it('names the backup using the clinic-local date', () => {
    const dir = tempDir();
    const db = openDb(join(dir, 'vetq.db'));
    seed(db);
    const file = runBackup(db, join(dir, 'backups'), {
      now: new Date('2026-12-30T20:00:00.000Z'),
      clinicTz: 'Asia/Manila',
    });
    expect(file).toBe(join(dir, 'backups', 'vetq-2026-12-31.db'));
    db.close();
  });

  it('keeps only the 14 most recent daily backups', () => {
    const dir = tempDir();
    const db = openDb(join(dir, 'vetq.db'));
    const backups = join(dir, 'backups');
    seed(db);
    for (let day = 1; day <= 16; day += 1) {
      runBackup(db, backups, {
        now: new Date(Date.UTC(2026, 11, day, 10, 0, 0)),
        clinicTz: 'UTC',
      });
    }
    const files = readdirSync(backups).sort();
    expect(files).toHaveLength(14);
    expect(files[0]).toBe('vetq-2026-12-03.db');
    expect(files[files.length - 1]).toBe('vetq-2026-12-16.db');
    expect(files).not.toContain('vetq-2026-12-01.db');
    expect(files).not.toContain('vetq-2026-12-02.db');
    db.close();
  });

  it('restoring a backup recovers 100% of tickets and settings (SC-013)', () => {
    const dir = tempDir();
    const dbPath = join(dir, 'vetq.db');
    const backups = join(dir, 'backups');
    const db = openDb(dbPath);
    seed(db);
    const backupPath = runBackup(db, backups, {
      now: new Date('2026-12-30T10:00:00.000Z'),
      clinicTz: 'UTC',
    })!;
    const ticketsBefore = db
      .prepare('SELECT number, pet_name, status FROM tickets ORDER BY number')
      .all();
    const settingsBefore = db
      .prepare('SELECT key, value FROM clinic_settings ORDER BY key')
      .all();

    db.prepare(
      `INSERT INTO tickets (day, number, code, type, priority, visit_reason, pet_name, owner_name, status, arrival_seq, created_at, updated_at)
       VALUES ('2026-12-30', 99, 'C99', 'walk_in', 'standard', 'Consultation', 'Extra', 'Owner', 'waiting', 99, '2026-12-30T11:00:00.000Z', '2026-12-30T11:00:00.000Z')`,
    ).run();
    db.prepare("UPDATE clinic_settings SET value = '09:00' WHERE key = 'operating_hours_open'").run();
    db.close();

    // Restore procedure from README: stop server, copy backup over vetq.db, clear stale WAL files.
    copyFileSync(backupPath, dbPath);
    for (const suffix of ['-wal', '-shm']) {
      if (existsSync(`${dbPath}${suffix}`)) rmSync(`${dbPath}${suffix}`, { force: true });
    }
    const restored = openDb(dbPath);
    expect(
      restored.prepare('SELECT number, pet_name, status FROM tickets ORDER BY number').all(),
    ).toEqual(ticketsBefore);
    expect(
      restored.prepare('SELECT key, value FROM clinic_settings ORDER BY key').all(),
    ).toEqual(settingsBefore);
    restored.close();
  });
});
