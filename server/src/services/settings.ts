import type { Db } from '../db.ts';

export function getSetting(db: Db, key: string): string | null {
  const row = db.prepare('SELECT value FROM clinic_settings WHERE key = ?').get(key) as
    | { value: string }
    | undefined;
  return row ? row.value : null;
}

export function getBooleanSetting(db: Db, key: string, fallback: boolean): boolean {
  const value = getSetting(db, key);
  if (value === null) return fallback;
  return value === 'true';
}

export function setSetting(db: Db, key: string, value: string): void {
  db.prepare(
    'INSERT INTO clinic_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
  ).run(key, value);
}

export function getClinicTimeZone(db: Db, fallback: string = 'UTC'): string {
  const value = getSetting(db, 'clinic_timezone')?.trim();
  if (value) {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: value });
      return value;
    } catch {
      // invalid stored value; fall back to env config
    }
  }
  return fallback;
}
