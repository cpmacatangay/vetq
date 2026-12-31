import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, apiFetch } from '../src/api.ts';
import { App } from '../src/App.tsx';
import { formatTime, formatWaitRange } from '../src/shared/format.ts';
import { TouchButton } from '../src/shared/TouchButton.tsx';
import { useLiveRevision } from '../src/shared/useLiveRevision.ts';

class MockEventSource {
  static instances: MockEventSource[] = [];
  listeners = new Map<string, Set<(ev: MessageEvent) => void>>();
  closed = false;

  constructor(public url: string) {
    MockEventSource.instances.push(this);
  }

  addEventListener(type: string, cb: (ev: MessageEvent) => void): void {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type)!.add(cb);
  }

  removeEventListener(type: string, cb: (ev: MessageEvent) => void): void {
    this.listeners.get(type)?.delete(cb);
  }

  close(): void {
    this.closed = true;
  }

  dispatch(type: string, payload?: unknown): void {
    const ev = { data: payload === undefined ? undefined : JSON.stringify(payload) } as MessageEvent;
    for (const cb of [...(this.listeners.get(type) ?? [])]) cb(ev);
  }
}

function Live({ onRev }: { onRev: (revision: number) => void }) {
  const { connected } = useLiveRevision(onRev);
  return <div data-testid="status">{connected ? 'online' : 'reconnecting'}</div>;
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  MockEventSource.instances = [];
});

describe('apiFetch', () => {
  it('returns parsed JSON on success', async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ hello: 'world' }),
    }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(apiFetch<{ hello: string }>('/api/test')).resolves.toEqual({ hello: 'world' });
    expect(fetchMock).toHaveBeenCalledWith('/api/test', expect.objectContaining({ credentials: 'same-origin' }));
  });

  it('throws ApiError with the error envelope on failure', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: false,
        status: 409,
        text: async () =>
          JSON.stringify({
            error: { code: 'ROOM_OCCUPIED', message: 'Room 1 is occupied', details: { room: 1 } },
          }),
      })),
    );
    const err = await apiFetch('/api/queue/call-next').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    const apiErr = err as ApiError;
    expect(apiErr.status).toBe(409);
    expect(apiErr.code).toBe('ROOM_OCCUPIED');
    expect(apiErr.message).toBe('Room 1 is occupied');
    expect(apiErr.details).toEqual({ room: 1 });
  });

  it('returns undefined for 204 responses', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 204, text: async () => '' })));
    await expect(apiFetch<void>('/api/auth/logout', { method: 'POST' })).resolves.toBeUndefined();
  });
});

describe('useLiveRevision', () => {
  it('debounces updates by 100 ms and coalesces bursts', () => {
    vi.useFakeTimers();
    vi.stubGlobal('EventSource', MockEventSource as unknown as typeof EventSource);
    const onRev = vi.fn();
    render(<Live onRev={onRev} />);

    const es = MockEventSource.instances.at(-1)!;
    expect(es.url).toBe('/api/events');
    expect(screen.getByTestId('status').textContent).toBe('reconnecting');

    act(() => es.dispatch('open'));
    expect(screen.getByTestId('status').textContent).toBe('online');

    act(() => es.dispatch('revision', { revision: 5 }));
    expect(onRev).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(100));
    expect(onRev).toHaveBeenCalledTimes(1);
    expect(onRev).toHaveBeenLastCalledWith(5);

    act(() => {
      es.dispatch('change', { revision: 6 });
      es.dispatch('change', { revision: 7 });
    });
    act(() => vi.advanceTimersByTime(100));
    expect(onRev).toHaveBeenCalledTimes(2);
    expect(onRev).toHaveBeenLastCalledWith(7);

    act(() => es.dispatch('change', { revision: 7 }));
    act(() => vi.advanceTimersByTime(100));
    expect(onRev).toHaveBeenCalledTimes(2);
  });

  it('shows reconnecting on error and forces a resync on the next revision', () => {
    vi.useFakeTimers();
    vi.stubGlobal('EventSource', MockEventSource as unknown as typeof EventSource);
    const onRev = vi.fn();
    const { unmount } = render(<Live onRev={onRev} />);
    const es = MockEventSource.instances.at(-1)!;

    act(() => es.dispatch('open'));
    act(() => es.dispatch('revision', { revision: 3 }));
    act(() => vi.advanceTimersByTime(100));
    expect(onRev).toHaveBeenCalledTimes(1);

    act(() => es.dispatch('error'));
    expect(screen.getByTestId('status').textContent).toBe('reconnecting');

    act(() => es.dispatch('open'));
    act(() => es.dispatch('revision', { revision: 3 }));
    act(() => vi.advanceTimersByTime(100));
    expect(screen.getByTestId('status').textContent).toBe('online');
    expect(onRev).toHaveBeenCalledTimes(2);
    expect(onRev).toHaveBeenLastCalledWith(3);

    unmount();
    expect(es.closed).toBe(true);
  });
});

describe('TouchButton and formatting', () => {
  it('renders an accessible button with the touch-button class', () => {
    const onClick = vi.fn();
    render(<TouchButton onClick={onClick}>Call next</TouchButton>);
    const button = screen.getByRole('button', { name: 'Call next' });
    expect(button.className).toContain('touch-button');
    expect(button.getAttribute('type')).toBe('button');
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('formats wait ranges and times', () => {
    expect(formatWaitRange({ minMinutes: 0, maxMinutes: 0 })).toBe('Next');
    expect(formatWaitRange({ minMinutes: 10, maxMinutes: 15 })).toBe('10–15 min');
    expect(formatWaitRange({ minMinutes: 5, maxMinutes: 5 })).toBe('5 min');
    expect(formatTime('2026-12-30T02:14:05.120Z', 'UTC')).toBe('02:14');
  });
});

describe('App route switch', () => {
  it('shows screen links at the root path', () => {
    render(<App pathname="/" />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('VetQ');
    for (const [name, href] of [
      ['Kiosk', '/kiosk'],
      ['Public display', '/display'],
      ['Staff console', '/staff'],
      ['Admin', '/admin'],
    ] as const) {
      expect(screen.getByRole('link', { name }).getAttribute('href')).toBe(href);
    }
  });

  it('shows not found for unknown paths', () => {
    render(<App pathname="/nope" />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Not found');
  });
});

describe('TouchButton loading and disabled reasons', () => {
  it('keeps its width and action name while loading, blocks clicks and shows a spinner', () => {
    const onClick = vi.fn();
    render(
      <TouchButton loading disabledReason="Please wait." onClick={onClick}>
        Sign in
      </TouchButton>,
    );
    const button = screen.getByRole('button', { name: 'Sign in' }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(button.getAttribute('aria-busy')).toBe('true');
    expect(button.getAttribute('title')).toBe('Please wait.');
    expect(button.querySelector('.touch-button__content')?.textContent).toBe('Sign in');
    expect(button.querySelector('.touch-button__spinner')?.getAttribute('aria-hidden')).toBe('true');
    fireEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('explains why a disabled button is unavailable', () => {
    render(
      <TouchButton disabled disabledReason="No one is waiting.">
        Call next
      </TouchButton>,
    );
    const button = screen.getByRole('button', { name: 'Call next' });
    expect(button.getAttribute('title')).toBe('No one is waiting.');
    expect(button.getAttribute('aria-description')).toBe('No one is waiting.');
  });
});
