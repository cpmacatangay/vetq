import { useEffect, useState } from 'react';
import { apiFetch } from '../api.ts';

interface DailySummary {
  date: string;
  issued: number;
  completed: number;
  skipped: number;
  noShow: number;
  cancelled: number;
  unfinished: number;
  avgWaitMinutes: number;
  avgServiceMinutes: number;
  byRoom: Array<{
    roomId: number;
    roomName: string;
    completed: number;
    avgServiceMinutes: number;
  }>;
  byHour: Array<{ hour: number; issued: number; completed: number }>;
}

interface RangeDaySummary {
  date: string;
  issued: number;
  completed: number;
  unfinished: number;
}

interface RangeSummary {
  totals: {
    issued: number;
    completed: number;
    unfinished: number;
    avgWaitMinutes: number;
    avgServiceMinutes: number;
  };
  days: RangeDaySummary[];
}

function clinicToday(timeZone?: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export function Reports({ timeZone }: { timeZone?: string }) {
  const [date, setDate] = useState<string | null>(null);
  const [summary, setSummary] = useState<DailySummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [from, setFrom] = useState<string | null>(null);
  const [to, setTo] = useState<string | null>(null);
  const [range, setRange] = useState<RangeSummary | null>(null);
  const activeDate = date ?? clinicToday(timeZone);
  const activeFrom = from ?? clinicToday(timeZone);
  const activeTo = to ?? clinicToday(timeZone);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await apiFetch<DailySummary>(
          `/api/reports/daily?date=${encodeURIComponent(activeDate)}`,
        );
        if (!cancelled) {
          setSummary(res);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setSummary(null);
          setError(err instanceof Error ? err.message : 'Could not load the daily summary');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeDate]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await apiFetch<RangeSummary>(
          `/api/reports/summary?from=${encodeURIComponent(activeFrom)}&to=${encodeURIComponent(activeTo)}`,
        );
        if (!cancelled) {
          setRange(res);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setRange(null);
          setError(err instanceof Error ? err.message : 'Could not load the range summary');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeFrom, activeTo]);

  const csvHref = `/api/reports/export.csv?from=${encodeURIComponent(activeFrom)}&to=${encodeURIComponent(activeTo)}`;

  return (
    <section className="card staff-reports" aria-label="Reports">
      <h2>Reports</h2>
      <label htmlFor="report-date">Report date</label>
      <input
        id="report-date"
        className="kiosk-input"
        type="date"
        value={activeDate}
        onChange={(event) => setDate(event.target.value)}
      />
      {error && (
        <p role="alert" className="staff-error">
          {error}
        </p>
      )}
      {summary && (
        <div className="report-daily">
          <p>Issued: {summary.issued}</p>
          <p>Completed: {summary.completed}</p>
          <p>Skipped: {summary.skipped}</p>
          <p>No-show: {summary.noShow}</p>
          <p>Cancelled: {summary.cancelled}</p>
          <p>Unfinished: {summary.unfinished}</p>
          <p>Average wait: {summary.avgWaitMinutes} min</p>
          <p>Average service: {summary.avgServiceMinutes} min</p>
          <h3>By room</h3>
          {summary.byRoom.length === 0 ? (
            <p>No completed tickets by room.</p>
          ) : (
            <ul>
              {summary.byRoom.map((room) => (
                <li key={room.roomId}>
                  {room.roomName}: {room.completed} completed · {room.avgServiceMinutes} min
                </li>
              ))}
            </ul>
          )}
          <h3>By hour</h3>
          {summary.byHour.length === 0 ? (
            <p>No activity recorded.</p>
          ) : (
            <ul>
              {summary.byHour.map((hour) => (
                <li key={hour.hour}>
                  {String(hour.hour).padStart(2, '0')}:00 · issued {hour.issued /* taste-skill-ignore: hour label */}, completed{' '}
                  {hour.completed}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <div className="report-export">
        <h3>Export tickets</h3>
        <label htmlFor="report-from">From</label>
        <input
          id="report-from"
          className="kiosk-input"
          type="date"
          value={activeFrom}
          onChange={(event) => setFrom(event.target.value)}
        />
        <label htmlFor="report-to">To</label>
        <input
          id="report-to"
          className="kiosk-input"
          type="date"
          value={activeTo}
          onChange={(event) => setTo(event.target.value)}
        />
        {range && (
          <div className="report-range">
            <h3>Range summary</h3>
            <p>Range issued: {range.totals.issued}</p>
            <p>Range completed: {range.totals.completed}</p>
            <p>Range unfinished: {range.totals.unfinished}</p>
            <p>Range average wait: {range.totals.avgWaitMinutes} min</p>
            <p>Range average service: {range.totals.avgServiceMinutes} min</p>
            {range.days.length === 0 ? (
              <p>No tickets in range.</p>
            ) : (
              <ul>
                {range.days.map((day) => (
                  <li key={day.date}>
                    {day.date}: issued {day.issued}, completed {day.completed}, unfinished{' '}
                    {day.unfinished}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        <a className="touch-button touch-button--secondary" href={csvHref} download>
          Export CSV
        </a>
      </div>
    </section>
  );
}
