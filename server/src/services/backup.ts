import { existsSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import type { Db } from '../db.ts';
import { clinicDateString } from '../time.ts';

export interface BackupOptions {
  now?: Date;
  clinicTz?: string;
  keep?: number;
}

const BACKUP_FILE = /^vetq-\d{4}-\d{2}-\d{2}\.db$/;

export function runBackup(db: Db, backupDir: string, opts: BackupOptions = {}): string {
  const now = opts.now ?? new Date();
  const clinicTz = opts.clinicTz ?? 'UTC';
  const keep = opts.keep ?? 14;
  const day = clinicDateString(now, clinicTz);
  mkdirSync(backupDir, { recursive: true });
  const target = join(backupDir, `vetq-${day}.db`);
  const temp = join(backupDir, `.vetq-${day}.tmp`);
  if (existsSync(temp)) rmSync(temp, { force: true });
  db.exec(`VACUUM INTO '${temp.replace(/'/g, "''")}'`);
  if (existsSync(target)) rmSync(target, { force: true });
  renameSync(temp, target);

  const files = readdirSync(backupDir)
    .filter((name) => BACKUP_FILE.test(name))
    .sort();
  for (const file of files.slice(0, Math.max(0, files.length - keep))) {
    rmSync(join(backupDir, file), { force: true });
  }
  return target;
}
