import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Reports } from '../src/staff/Reports.tsx';

interface MockReply {
  status?: number;
  body?: unknown;
}

function installFetch(handler: (url: string) => MockReply | Promise<MockReply>) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    const reply = await handler(url);
    const status = reply.status ?? 200;
    return {
      ok: status >= 200 && status < 300,
      status,
      text: async () => (reply.body === undefined ? '' : JSON.stringify(reply.body)),
    };
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function localToday(): string {
  const date = new Date();
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

const summaryFor = (date: string, issued: number) => ({
  date,
  issued,
  completed: 1,
  skipped: 1,
  noShow: 1,
  cancelled: 1,
  unfinished: 2,
  avgWaitMinutes: 12.5,
  avgServiceMinutes: 11.7,
  byRoom: [{ roomId: 1, roomName: 'Room 1', completed: 1, avgServiceMinutes: 11.7 }],
  byHour: [{ hour: 9, issued: 3, completed: 1 }],
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Reports', () => {
  it('shows the daily summary, refreshes on date change, and builds the CSV link', async () => {
    const fetchMock = installFetch((url) => {
      if (url.startsWith('/api/reports/daily?date=')) {
        const date = decodeURIComponent(url.split('date=')[1] ?? '');
        return { body: summaryFor(date, date === '2026-12-30' ? 9 : 6) };
      }
      if (url.startsWith('/api/reports/summary?from=')) {
        return {
          body: {
            totals: {
              issued: 7,
              completed: 2,
              unfinished: 1,
              avgWaitMinutes: 4.5,
              avgServiceMinutes: 9.2,
            },
            days: [{ date: '2026-12-01', issued: 7, completed: 2, unfinished: 1 }],
          },
        };
      }
      return { status: 404, body: {} };
    });
    render(<Reports />);

    expect(await screen.findByText('Issued: 6')).toBeTruthy();
    expect(screen.getByText('Completed: 1')).toBeTruthy();
    expect(screen.getByText('Skipped: 1')).toBeTruthy();
    expect(screen.getByText('No-show: 1')).toBeTruthy();
    expect(screen.getByText('Cancelled: 1')).toBeTruthy();
    expect(screen.getByText('Unfinished: 2')).toBeTruthy();
    expect(screen.getByText('Average wait: 12.5 min')).toBeTruthy();
    expect(screen.getByText('Average service: 11.7 min')).toBeTruthy();
    expect(screen.getByText('Room 1: 1 completed · 11.7 min')).toBeTruthy();
    expect(screen.getByText('09:00 · issued 3, completed 1')).toBeTruthy();
    expect(String(fetchMock.mock.calls[0]![0])).toBe(
      `/api/reports/daily?date=${localToday()}`,
    );

    fireEvent.change(screen.getByLabelText('Report date'), {
      target: { value: '2026-12-30' },
    });
    expect(await screen.findByText('Issued: 9')).toBeTruthy();

    const link = screen.getByRole('link', { name: 'Export CSV' });
    expect(link.getAttribute('href')).toBe(
      `/api/reports/export.csv?from=${localToday()}&to=${localToday()}`,
    );
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-12-01' } });
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '2026-12-31' } });
    expect(link.getAttribute('href')).toBe('/api/reports/export.csv?from=2026-12-01&to=2026-12-31');

    expect(await screen.findByRole('heading', { name: 'Range summary' })).toBeTruthy();
    expect(screen.getByText('Range issued: 7')).toBeTruthy();
    expect(screen.getByText('Range completed: 2')).toBeTruthy();
    expect(screen.getByText('Range unfinished: 1')).toBeTruthy();
    expect(screen.getByText('Range average wait: 4.5 min')).toBeTruthy();
    expect(screen.getByText('Range average service: 9.2 min')).toBeTruthy();
    expect(screen.getByText('2026-12-01: issued 7, completed 2, unfinished 1')).toBeTruthy();
    const summaryCalls = fetchMock.mock.calls
      .map(([url]) => String(url))
      .filter((url) => url.startsWith('/api/reports/summary?'));
    expect(summaryCalls).toContain(`/api/reports/summary?from=${localToday()}&to=${localToday()}`);
    await waitFor(() =>
      expect(summaryCalls).toContain('/api/reports/summary?from=2026-12-01&to=2026-12-31'),
    );
  });

  it('shows an error when the daily summary fails to load', async () => {
    installFetch(() => ({
      status: 500,
      body: { error: { code: 'INTERNAL_ERROR', message: 'Summary unavailable' } },
    }));
    render(<Reports />);
    expect((await screen.findByRole('alert')).textContent).toContain('Summary unavailable');
  });
});
