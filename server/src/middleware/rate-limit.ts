import type { FastifyInstance } from 'fastify';
import { AppError } from '../errors.ts';

export interface RateLimitOptions {
  limit?: number;
  windowMs?: number;
  now?: () => number;
}

export function createRateLimiter(opts: RateLimitOptions = {}): (key: string) => boolean {
  const limit = opts.limit ?? 60;
  const windowMs = opts.windowMs ?? 60_000;
  const now = opts.now ?? Date.now;
  const hits = new Map<string, number[]>();

  return (key: string) => {
    const time = now();
    const cutoff = time - windowMs;
    const recent = (hits.get(key) ?? []).filter((timestamp) => timestamp > cutoff);
    if (recent.length >= limit) {
      hits.set(key, recent);
      return false;
    }
    recent.push(time);
    hits.set(key, recent);
    return true;
  };
}

export function registerPublicRateLimit(
  app: FastifyInstance,
  opts: RateLimitOptions = {},
): void {
  const limit = opts.limit ?? 60;
  const consume = createRateLimiter(opts);
  app.addHook('onRequest', async (request) => {
    const path = request.url.split('?')[0] ?? '';
    if (!path.startsWith('/api/kiosk/') && !path.startsWith('/api/public/')) return;
    if (!consume(request.ip)) {
      throw new AppError(429, 'RATE_LIMITED', `Too many requests: limit is ${limit} per minute`);
    }
  });
}
