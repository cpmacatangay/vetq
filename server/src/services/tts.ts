import { existsSync } from "node:fs";
import { join } from "node:path";
import { env } from "@huggingface/transformers";
import { KokoroTTS, type GenerateOptions } from "kokoro-js";

export const KOKORO_MODEL_ID = "onnx-community/Kokoro-82M-v1.0-ONNX";
export const DEFAULT_KOKORO_VOICE = "am_michael";

export interface AnnouncementSynthesizer {
  synthesize(text: string): Promise<Buffer | null>;
}

const MAX_CACHE_ENTRIES = 200;

function encodePcm16Wav(samples: Float32Array, sampleRate: number): Buffer {
  const dataSize = samples.length * 2;
  const buffer = Buffer.alloc(44 + dataSize);
  buffer.write("RIFF", 0, "ascii");
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write("WAVE", 8, "ascii");
  buffer.write("fmt ", 12, "ascii");
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write("data", 36, "ascii");
  buffer.writeUInt32LE(dataSize, 40);
  for (let i = 0; i < samples.length; i += 1) {
    const value = Math.max(-1, Math.min(1, samples[i] ?? 0));
    buffer.writeInt16LE(Math.round(value * 32767), 44 + i * 2);
  }
  return buffer;
}

export class KokoroAnnouncementSynthesizer implements AnnouncementSynthesizer {
  private readonly modelDir: string;
  private readonly voice: string;
  private loading: Promise<KokoroTTS> | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private readonly cache = new Map<string, Buffer>();

  constructor(modelDir: string, voice: string = DEFAULT_KOKORO_VOICE) {
    this.modelDir = modelDir;
    this.voice = voice;
  }

  private hasModel(): boolean {
    const modelPath = join(this.modelDir, ...KOKORO_MODEL_ID.split("/"));
    return (
      existsSync(join(modelPath, "config.json")) &&
      existsSync(join(modelPath, "onnx", "model_quantized.onnx"))
    );
  }

  private getTts(): Promise<KokoroTTS> {
    if (!this.loading) {
      env.allowRemoteModels = false;
      env.localModelPath = this.modelDir;
      this.loading = KokoroTTS.from_pretrained(KOKORO_MODEL_ID, {
        dtype: "q8",
        device: "cpu",
      }).catch((err) => {
        this.loading = null;
        throw err;
      });
    }
    return this.loading;
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const result = this.queue.then(task, task);
    this.queue = result.catch(() => undefined);
    return result;
  }

  async synthesize(text: string): Promise<Buffer | null> {
    const key = `${this.voice}:${text}`;
    const cached = this.cache.get(key);
    if (cached) return cached;
    if (!this.hasModel()) return null;
    try {
      const wav = await this.enqueue(async () => {
        const tts = await this.getTts();
        const audio = await tts.generate(text, {
          voice: this.voice as GenerateOptions["voice"],
        });
        return encodePcm16Wav(audio.audio, audio.sampling_rate);
      });
      this.cache.set(key, wav);
      if (this.cache.size > MAX_CACHE_ENTRIES) {
        const oldest = this.cache.keys().next().value;
        if (oldest !== undefined) this.cache.delete(oldest);
      }
      return wav;
    } catch {
      return null;
    }
  }
}
