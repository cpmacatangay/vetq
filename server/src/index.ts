import { join } from 'node:path';
import { buildApp } from './app.ts';
import { loadConfig } from './config.ts';
import { migrate, openDb } from './db.ts';
import { runBackup } from './services/backup.ts';
import { getClinicTimeZone } from './services/settings.ts';
import { runSweep } from './services/sweep.ts';
import {
  DEFAULT_KOKORO_VOICE,
  KokoroAnnouncementSynthesizer,
} from './services/tts.ts';

const config = loadConfig();
const db = openDb(config.dataDir === ':memory:' ? ':memory:' : join(config.dataDir, 'vetq.db'));
migrate(db, { clinicTz: config.clinicTz });

const ttsModelDir = process.env.KOKORO_MODEL_DIR?.trim() || join(config.dataDir, 'models');
const ttsVoice = process.env.KOKORO_VOICE?.trim() || DEFAULT_KOKORO_VOICE;
const tts = new KokoroAnnouncementSynthesizer(ttsModelDir, ttsVoice);
const app = buildApp({ db, config, logger: true, tts });
const backupDir = join(config.dataDir, 'backups');

const sweepSafely = () => {
  try {
    runSweep(db, { clinicTz: getClinicTimeZone(db, config.clinicTz), hub: app.hub });
  } catch (err) {
    app.log.error(err);
  }
};
const backupSafely = () => {
  try {
    runBackup(db, backupDir, { clinicTz: getClinicTimeZone(db, config.clinicTz) });
  } catch (err) {
    app.log.error(err);
  }
};

sweepSafely();
backupSafely();
const sweepTimer = setInterval(sweepSafely, 60 * 60 * 1000);
const backupTimer = setInterval(backupSafely, 24 * 60 * 60 * 1000);
sweepTimer.unref();
backupTimer.unref();

const shutdown = async () => {
  clearInterval(sweepTimer);
  clearInterval(backupTimer);
  try {
    await app.close();
  } finally {
    db.close();
  }
};
process.on('SIGINT', () => void shutdown().then(() => process.exit(0)));
process.on('SIGTERM', () => void shutdown().then(() => process.exit(0)));

try {
  await app.listen({ port: config.port, host: '0.0.0.0' });
} catch (err) {
  app.log.error(err);
  process.exit(1);
}
