import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { env } from '@huggingface/transformers';
import { KokoroTTS, type GenerateOptions } from 'kokoro-js';
import { loadConfig } from '../src/config.ts';
import { DEFAULT_KOKORO_VOICE, KOKORO_MODEL_ID } from '../src/services/tts.ts';

const config = loadConfig();
const modelDir = process.env.KOKORO_MODEL_DIR?.trim() || join(config.dataDir, 'models');
const voice = process.env.KOKORO_VOICE?.trim() || DEFAULT_KOKORO_VOICE;

mkdirSync(modelDir, { recursive: true });
env.cacheDir = modelDir;
env.allowRemoteModels = true;

console.log(`Downloading Kokoro model ${KOKORO_MODEL_ID} (q8) to ${modelDir}...`);
const started = Date.now();
const lastLogged = new Map<string, number>();
const tts = await KokoroTTS.from_pretrained(KOKORO_MODEL_ID, {
  dtype: 'q8',
  device: 'cpu',
  progress_callback: (progress: { status?: string; progress?: number; file?: string }) => {
    if (progress.status === 'progress' && typeof progress.progress === 'number') {
      const pct = Math.floor(progress.progress / 20) * 20;
      const file = progress.file ?? 'model';
      if ((lastLogged.get(file) ?? -1) < pct) {
        lastLogged.set(file, pct);
        console.log(`  ${file}: ${pct}%`);
      }
    }
  },
});
const audio = await tts.generate('Ticket A01, Room 1', { voice: voice as GenerateOptions['voice'] });
console.log(
  `Kokoro TTS ready: voice ${voice}, ${audio.audio.length} samples at ${audio.sampling_rate} Hz (${Date.now() - started} ms).`,
);
