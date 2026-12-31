import type { Db } from '../db.ts';
import { inTransaction } from '../db.ts';
import type { RevisionHub } from './revision-hub.ts';

export function getRevision(db: Db): number {
  const row = db.prepare("SELECT value FROM meta WHERE key = 'revision'").get() as
    | { value: string }
    | undefined;
  return row ? Number(row.value) : 0;
}

export function bumpRevision(db: Db): number {
  db.prepare("UPDATE meta SET value = CAST(value AS INTEGER) + 1 WHERE key = 'revision'").run();
  return getRevision(db);
}

export function mutateWithRevision<T>(db: Db, hub: RevisionHub, fn: () => T): T {
  let revision = 0;
  const result = inTransaction(db, () => {
    const value = fn();
    revision = bumpRevision(db);
    return value;
  });
  hub.broadcast(revision);
  return result;
}
