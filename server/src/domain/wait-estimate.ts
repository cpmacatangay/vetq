export interface WaitRange {
  minMinutes: number;
  maxMinutes: number;
}

export const DEFAULT_AVG_SERVICE_MINUTES = 15;
export const MIN_SERVICE_SAMPLES = 3;

export function averageServiceMinutes(samples: readonly number[]): number {
  const valid = samples.filter((s) => Number.isFinite(s) && s >= 0);
  if (valid.length < MIN_SERVICE_SAMPLES) return DEFAULT_AVG_SERVICE_MINUTES;
  return valid.reduce((sum, value) => sum + value, 0) / valid.length;
}

export function estimateWaitRange(
  position: number,
  activeRooms: number,
  recentServiceMinutes: readonly number[],
): WaitRange {
  const pos = Math.max(1, Math.floor(position));
  const rooms = Math.max(1, Math.floor(activeRooms));
  const average = averageServiceMinutes(recentServiceMinutes);
  const ahead = Math.ceil((pos - 1) / rooms);
  const wait = ahead * average;
  if (wait <= 0) return { minMinutes: 0, maxMinutes: 0 };
  const minMinutes = Math.max(0, Math.floor((0.75 * wait) / 5) * 5);
  const maxMinutes = Math.ceil((1.25 * wait) / 5) * 5;
  return { minMinutes, maxMinutes };
}
