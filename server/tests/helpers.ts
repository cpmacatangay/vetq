import type { AppConfig } from '../src/config.ts';
import type { Db } from '../src/db.ts';
import { migrate, openDb } from '../src/db.ts';

export function makeConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  return {
    port: 0,
    dataDir: ':memory:',
    clinicTz: 'UTC',
    session: { cookieName: 'vetq_session', maxAgeHours: 12 },
    ...overrides,
  };
}

export function makeDb(clinicTz = 'UTC'): Db {
  const db = openDb(':memory:');
  migrate(db, { clinicTz });
  return db;
}
