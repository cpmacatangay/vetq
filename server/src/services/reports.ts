import type { Db } from '../db.ts';
import type { TicketStatus } from './tickets.ts';

export interface DailyRoomBreakdown {
  roomId: number;
  roomName: string;
  completed: number;
  avgServiceMinutes: number;
}

export interface HourBreakdown {
  hour: number;
  issued: number;
  completed: number;
}

export interface DailySummary {
  date: string;
  issued: number;
  completed: number;
  skipped: number;
  noShow: number;
  cancelled: number;
  unfinished: number;
  avgWaitMinutes: number;
  avgServiceMinutes: number;
  byRoom: DailyRoomBreakdown[];
  byHour: HourBreakdown[];
}

export interface RangeDaySummary {
  date: string;
  issued: number;
  completed: number;
  skipped: number;
  noShow: number;
  cancelled: number;
  unfinished: number;
  avgWaitMinutes: number;
  avgServiceMinutes: number;
}

export interface RangeTotals {
  issued: number;
  completed: number;
  skipped: number;
  noShow: number;
  cancelled: number;
  unfinished: number;
  avgWaitMinutes: number;
  avgServiceMinutes: number;
}

export interface RangeSummary {
  totals: RangeTotals;
  days: RangeDaySummary[];
}

interface ReportTicket {
  id: number;
  day: string;
  number: string;
  type: string;
  priority: string;
  visit_reason: string;
  pet_name: string;
  owner_name: string;
  status: TicketStatus;
  room_id: number | null;
  created_at: string;
  called_at: string | null;
  service_started_at: string | null;
  completed_at: string | null;
  room_name: string | null;
}

const REPORT_SELECT = `SELECT t.id, t.day, t.code AS number, t.type, t.priority, t.visit_reason, t.pet_name,
       t.owner_name, t.status, t.room_id, t.created_at, t.called_at, t.service_started_at,
       t.completed_at, r.name AS room_name
  FROM tickets t
  LEFT JOIN rooms r ON r.id = t.room_id`;

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function minutesBetween(fromIso: string, toIso: string): number {
  return (new Date(toIso).getTime() - new Date(fromIso).getTime()) / 60000;
}

function fetchFirstCalls(db: Db, from: string, to: string): Map<number, string> {
  const rows = db
    .prepare(
      `SELECT e.ticket_id AS ticket_id, MIN(e.created_at) AS first_called_at
       FROM ticket_events e
       JOIN tickets t ON t.id = e.ticket_id
       WHERE e.action = 'called' AND t.day >= ? AND t.day <= ?
       GROUP BY e.ticket_id`,
    )
    .all(from, to) as Array<{ ticket_id: number; first_called_at: string }>;
  return new Map(rows.map((row) => [row.ticket_id, row.first_called_at]));
}

function computeCounts(tickets: readonly ReportTicket[]) {
  let completed = 0;
  let skipped = 0;
  let noShow = 0;
  let cancelled = 0;
  let unfinished = 0;
  for (const ticket of tickets) {
    if (ticket.status === 'completed') completed += 1;
    else if (ticket.status === 'skipped') skipped += 1;
    else if (ticket.status === 'no_show') noShow += 1;
    else if (ticket.status === 'cancelled') cancelled += 1;
    else unfinished += 1;
  }
  return { issued: tickets.length, completed, skipped, noShow, cancelled, unfinished };
}

function computeAverages(tickets: readonly ReportTicket[], firstCalls: Map<number, string>) {
  const waitSamples: number[] = [];
  const serviceSamples: number[] = [];
  for (const ticket of tickets) {
    const firstCalled = firstCalls.get(ticket.id);
    if (firstCalled) waitSamples.push(minutesBetween(ticket.created_at, firstCalled));
    if (ticket.completed_at && ticket.service_started_at) {
      serviceSamples.push(minutesBetween(ticket.service_started_at, ticket.completed_at));
    }
  }
  const mean = (samples: number[]) =>
    samples.length === 0
      ? 0
      : round1(samples.reduce((sum, value) => sum + value, 0) / samples.length);
  return { avgWaitMinutes: mean(waitSamples), avgServiceMinutes: mean(serviceSamples) };
}

function localHour(iso: string, formatter: Intl.DateTimeFormat): number {
  const hour = formatter
    .formatToParts(new Date(iso))
    .find((part) => part.type === 'hour')?.value;
  return Number(hour ?? '0') % 24;
}

function datesBetween(from: string, to: string): string[] {
  const dates: string[] = [];
  const current = new Date(`${from}T00:00:00.000Z`);
  const end = new Date(`${to}T00:00:00.000Z`);
  while (current.getTime() <= end.getTime()) {
    dates.push(current.toISOString().slice(0, 10));
    current.setUTCDate(current.getUTCDate() + 1);
  }
  return dates;
}

export function getDailySummary(
  db: Db,
  date: string,
  opts: { clinicTz?: string } = {},
): DailySummary {
  const clinicTz = opts.clinicTz ?? 'UTC';
  const tickets = db
    .prepare(`${REPORT_SELECT} WHERE t.day = ?`)
    .all(date) as unknown as ReportTicket[];
  const firstCalls = fetchFirstCalls(db, date, date);
  const counts = computeCounts(tickets);
  const averages = computeAverages(tickets, firstCalls);

  const roomStats = new Map<
    number,
    { roomName: string; completed: number; serviceSamples: number[] }
  >();
  for (const ticket of tickets) {
    if (ticket.status !== 'completed' || ticket.room_id === null) continue;
    const roomName = ticket.room_name ?? '';
    const entry = roomStats.get(ticket.room_id) ?? {
      roomName,
      completed: 0,
      serviceSamples: [],
    };
    entry.completed += 1;
    if (ticket.completed_at && ticket.service_started_at) {
      entry.serviceSamples.push(minutesBetween(ticket.service_started_at, ticket.completed_at));
    }
    roomStats.set(ticket.room_id, entry);
  }
  const byRoom: DailyRoomBreakdown[] = [...roomStats.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([roomId, stats]) => ({
      roomId,
      roomName: stats.roomName,
      completed: stats.completed,
      avgServiceMinutes:
        stats.serviceSamples.length === 0
          ? 0
          : round1(
              stats.serviceSamples.reduce((sum, value) => sum + value, 0) /
                stats.serviceSamples.length,
            ),
    }));

  const hourFormatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: clinicTz,
    hour: '2-digit',
    hourCycle: 'h23',
  });
  const issuedByHour = new Map<number, number>();
  const completedByHour = new Map<number, number>();
  for (const ticket of tickets) {
    const createdHour = localHour(ticket.created_at, hourFormatter);
    issuedByHour.set(createdHour, (issuedByHour.get(createdHour) ?? 0) + 1);
    if (ticket.status === 'completed' && ticket.completed_at) {
      const completedHour = localHour(ticket.completed_at, hourFormatter);
      completedByHour.set(completedHour, (completedByHour.get(completedHour) ?? 0) + 1);
    }
  }
  const hours = [...new Set([...issuedByHour.keys(), ...completedByHour.keys()])].sort(
    (a, b) => a - b,
  );
  const byHour: HourBreakdown[] = hours.map((hour) => ({
    hour,
    issued: issuedByHour.get(hour) ?? 0,
    completed: completedByHour.get(hour) ?? 0,
  }));

  return {
    date,
    ...counts,
    ...averages,
    byRoom,
    byHour,
  };
}

export function getRangeSummary(
  db: Db,
  from: string,
  to: string,
  _opts: { clinicTz?: string } = {},
): RangeSummary {
  const tickets = db
    .prepare(`${REPORT_SELECT} WHERE t.day >= ? AND t.day <= ? ORDER BY t.day ASC, t.number ASC`)
    .all(from, to) as unknown as ReportTicket[];
  const firstCalls = fetchFirstCalls(db, from, to);

  const byDay = new Map<string, ReportTicket[]>();
  for (const ticket of tickets) {
    const list = byDay.get(ticket.day) ?? [];
    list.push(ticket);
    byDay.set(ticket.day, list);
  }

  const days: RangeDaySummary[] = datesBetween(from, to).map((date) => {
    const dayTickets = byDay.get(date) ?? [];
    return {
      date,
      ...computeCounts(dayTickets),
      ...computeAverages(dayTickets, firstCalls),
    };
  });

  return {
    totals: {
      ...computeCounts(tickets),
      ...computeAverages(tickets, firstCalls),
    },
    days,
  };
}

function csvField(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  const text = String(value);
  if (/[",\r\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

export function exportTicketsCsv(db: Db, from: string, to: string): string {
  const tickets = db
    .prepare(`${REPORT_SELECT} WHERE t.day >= ? AND t.day <= ? ORDER BY t.day ASC, t.number ASC`)
    .all(from, to) as unknown as ReportTicket[];
  const firstCalls = fetchFirstCalls(db, from, to);
  const header =
    'day,number,type,priority,visitReason,petName,ownerName,status,roomName,createdAt,calledAt,serviceStartedAt,completedAt,waitMinutes,serviceMinutes';
  const lines = [header];
  for (const ticket of tickets) {
    const firstCalled = firstCalls.get(ticket.id);
    const waitMinutes = firstCalled ? round1(minutesBetween(ticket.created_at, firstCalled)) : null;
    const serviceMinutes =
      ticket.completed_at && ticket.service_started_at
        ? round1(minutesBetween(ticket.service_started_at, ticket.completed_at))
        : null;
    lines.push(
      [
        ticket.day,
        ticket.number,
        ticket.type,
        ticket.priority,
        ticket.visit_reason,
        ticket.pet_name,
        ticket.owner_name,
        ticket.status,
        ticket.room_name ?? '',
        ticket.created_at,
        ticket.called_at ?? '',
        ticket.service_started_at ?? '',
        ticket.completed_at ?? '',
        waitMinutes ?? '',
        serviceMinutes ?? '',
      ]
        .map(csvField)
        .join(','),
    );
  }
  return `\uFEFF${lines.join('\n')}\n`;
}
