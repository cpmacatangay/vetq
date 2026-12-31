export interface SessionConfig {
  cookieName: string;
  maxAgeHours: number;
}

export interface AppConfig {
  port: number;
  dataDir: string;
  clinicTz: string;
  session: SessionConfig;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const rawPort = env.PORT ?? '3000';
  const port = Number(rawPort);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`Invalid PORT: ${rawPort}`);
  }
  const dataDir = env.DATA_DIR?.trim() || './data';
  const clinicTz =
    env.CLINIC_TZ?.trim() || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  return {
    port,
    dataDir,
    clinicTz,
    session: { cookieName: 'vetq_session', maxAgeHours: 12 },
  };
}
