import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export type Db = DatabaseSync;

const migrationsDir = fileURLToPath(new URL('./migrations', import.meta.url));

export function openDb(filePath: string): Db {
  if (filePath !== ':memory:') {
    mkdirSync(dirname(filePath), { recursive: true });
  }
  const db = new DatabaseSync(filePath);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA foreign_keys = ON;');
  return db;
}

export function inTransaction<T>(db: Db, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function migrate(db: Db, opts: { clinicTz?: string } = {}): number {
  const current = (db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version;
  const files = readdirSync(migrationsDir)
    .filter((f) => /^\d+_.*\.sql$/.test(f))
    .sort();
  let applied = 0;
  for (const file of files) {
    const version = Number(file.split('_')[0]);
    if (version <= current) continue;
    const sql = readFileSync(join(migrationsDir, file), 'utf8');
    inTransaction(db, () => {
      db.exec(sql);
      db.exec(`PRAGMA user_version = ${version}`);
    });
    applied += 1;
  }

  const tzRow = db
    .prepare("SELECT value FROM clinic_settings WHERE key = 'clinic_timezone'")
    .get() as { value: string } | undefined;
  if (!tzRow || tzRow.value === '') {
    const tz =
      opts.clinicTz ||
      Intl.DateTimeFormat().resolvedOptions().timeZone ||
      'UTC';
    db.prepare(
      "INSERT INTO clinic_settings (key, value) VALUES ('clinic_timezone', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    ).run(tz);
  }
  return applied;
}
