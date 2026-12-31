export interface WaitRange {
  minMinutes: number;
  maxMinutes: number;
}

export function formatWaitRange(range: WaitRange): string {
  if (range.maxMinutes <= 0) return 'Next';
  if (range.minMinutes === range.maxMinutes) return `${range.minMinutes} min`;
  return `${range.minMinutes}–${range.maxMinutes} min`;
}

export function formatTime(iso: string, timeZone?: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone,
  }).format(new Date(iso));
}

export function formatDateTime(iso: string, timeZone?: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone,
  }).format(new Date(iso));
}

function timeZoneOffsetMs(utcMs: number, timeZone: string): number {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  const parts = formatter.formatToParts(new Date(utcMs));
  const part = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? '0');
  const asUtc = Date.UTC(
    part('year'),
    part('month') - 1,
    part('day'),
    part('hour'),
    part('minute'),
    part('second'),
  );
  return asUtc - utcMs;
}

export function clinicDateTimeToIso(local: string, timeZone: string): string {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local)) return new Date(local).toISOString();
  const naive = Date.parse(`${local}:00.000Z`);
  const first = naive - timeZoneOffsetMs(naive, timeZone);
  const second = naive - timeZoneOffsetMs(first, timeZone);
  return new Date(second).toISOString();
}
