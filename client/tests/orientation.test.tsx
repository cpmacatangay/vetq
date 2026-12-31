import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DisplayApp } from '../src/display/DisplayApp.tsx';
import { KioskApp } from '../src/kiosk/KioskApp.tsx';
import { useOrientation, orientationForWidthHeight } from '../src/shared/useOrientation.ts';
import { QueueBoard } from '../src/staff/QueueBoard.tsx';
import type { QueueSnapshot, StaffUser } from '../src/staff/types.ts';

interface MockReply {
  status?: number;
  body?: unknown;
}
type Handler = (url: string, init?: RequestInit) => MockReply | Promise<MockReply>;

function installFetch(handler: Handler) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const reply = await handler(url, init);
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

function installMatchMedia(initialPortrait: boolean) {
  let matches = initialPortrait;
  const listeners = new Set<(event: { matches: boolean }) => void>();
  const mql = {
    get matches() {
      return matches;
    },
    media: '(orientation: portrait)',
    addEventListener: (_type: string, cb: (event: { matches: boolean }) => void) => {
      listeners.add(cb);
    },
    removeEventListener: (_type: string, cb: (event: { matches: boolean }) => void) => {
      listeners.delete(cb);
    },
  };
  vi.stubGlobal('matchMedia', vi.fn(() => mql));
  return {
    set(next: boolean) {
      matches = next;
      for (const cb of [...listeners]) cb({ matches: next });
    },
    listenerCount: () => listeners.size,
  };
}

function Probe() {
  const orientation = useOrientation();
  return <div data-testid="orientation">{orientation}</div>;
}

afterEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1024 });
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: 768 });
});

describe('useOrientation', () => {
  it('tracks matchMedia orientation changes and cleans up listeners', () => {
    const media = installMatchMedia(false);
    const { unmount } = render(<Probe />);
    expect(screen.getByTestId('orientation').textContent).toBe('landscape');
    act(() => media.set(true));
    expect(screen.getByTestId('orientation').textContent).toBe('portrait');
    act(() => media.set(false));
    expect(screen.getByTestId('orientation').textContent).toBe('landscape');
    unmount();
    expect(media.listenerCount()).toBe(0);
  });

  it('falls back to window dimensions and exposes the pure helper', () => {
    expect(orientationForWidthHeight(1920, 1080)).toBe('landscape');
    expect(orientationForWidthHeight(1080, 1920)).toBe('portrait');
    vi.stubGlobal('matchMedia', undefined);
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1080 });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 1920 });
    render(<Probe />);
    expect(screen.getByTestId('orientation').textContent).toBe('portrait');
    act(() => {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1920 });
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: 1080 });
      window.dispatchEvent(new Event('resize'));
    });
    expect(screen.getByTestId('orientation').textContent).toBe('landscape');
  });
});

describe('kiosk and display orientation', () => {
  it('flips kiosk orientation without losing in-progress input', async () => {
    const media = installMatchMedia(false);
    installFetch((url) => {
      if (url === '/api/kiosk/bootstrap') {
        return {
          body: {
            clinicName: 'VetQ Clinic',
            visitReasons: [
              { id: 1, name: 'Consultation' },
              { id: 2, name: 'Check-up' },
            ],
          },
        };
      }
      return { status: 404, body: {} };
    });
    const { container } = render(<KioskApp />);
    await screen.findByRole('heading', { name: 'VetQ Clinic' });
    const root = () => container.querySelector('.kiosk-root')!;
    expect(root().getAttribute('data-orientation')).toBe('landscape');

    fireEvent.click(screen.getByRole('button', { name: 'Take a ticket' }));
    fireEvent.click(screen.getByRole('button', { name: 'Check-up' }));
    fireEvent.change(screen.getByLabelText('Pet name'), { target: { value: 'Luna' } });

    act(() => media.set(true));
    expect(root().getAttribute('data-orientation')).toBe('portrait');
    expect((screen.getByLabelText('Pet name') as HTMLInputElement).value).toBe('Luna');
    expect(screen.queryByRole('button', { name: 'Check-up' })).toBeNull();
  });

  it('sets display orientation and keeps its controls labelled', async () => {
    const media = installMatchMedia(true);
    installFetch((url) => {
      if (url === '/api/public/board') {
        return {
          body: {
            revision: 1,
            announcementsEnabled: true,
            called: [
              {
                number: '3',
                petName: 'Luna',
                roomName: 'Room 1',
                calledAt: '2026-12-30T02:00:00.000Z',
              },
            ],
            next: [{ number: '4', petName: 'Milo' }],
            updatedAt: 'x',
          },
        };
      }
      return { status: 404, body: {} };
    });
    const { container } = render(<DisplayApp />);
    await screen.findByText('Ticket 3');
    const root = () => container.querySelector('.display-screen')!;
    expect(root().getAttribute('data-orientation')).toBe('portrait');
    act(() => media.set(false));
    expect(root().getAttribute('data-orientation')).toBe('landscape');
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });
});

describe('accessibility contract', () => {
  it('defines touch-size tokens, focus visibility, reduced motion, and orientation rules in CSS', () => {
    const srcDir = existsSync(resolve(process.cwd(), 'src', 'theme.css'))
      ? resolve(process.cwd(), 'src')
      : resolve(process.cwd(), 'client', 'src');
    const read = (name: string) => readFileSync(resolve(srcDir, name), 'utf8');
    const theme = read('theme.css');
    expect(theme).toContain('--touch-min: 3rem');
    expect(theme).toMatch(/:focus-visible\s*\{[^}]*outline:\s*3px solid/s);
    expect(theme).toContain('@media (prefers-reduced-motion: reduce)');
    const app = read('app.css');
    expect(app).toMatch(/\.touch-button\s*\{[^}]*min-height:\s*var\(--touch-min\)/s);
    expect(app).toMatch(/\.touch-button\s*\{[^}]*min-width:\s*var\(--touch-min\)/s);
    const kiosk = read('kiosk/kiosk.css');
    expect(kiosk).toContain('@media (orientation: portrait)');
    expect(kiosk).toContain('@media (orientation: landscape)');
    const display = read('display/display.css');
    expect(display).toContain('@media (orientation: landscape)');
    const staff = read('staff/staff.css');
    expect(staff).toContain('@media (max-width: 56.25rem)');
    const admin = read('admin/admin.css');
    expect(admin).toContain('@media (max-width: 56.25rem)');
  });

  it('renders labelled, native, keyboard-operable kiosk controls', async () => {
    installFetch((url) => {
      if (url === '/api/kiosk/bootstrap') {
        return {
          body: {
            clinicName: 'VetQ Clinic',
            visitReasons: [
              { id: 1, name: 'Consultation' },
              { id: 2, name: 'Check-up' },
            ],
          },
        };
      }
      return { status: 404, body: {} };
    });
    const { container } = render(<KioskApp />);
    await screen.findByRole('heading', { name: 'VetQ Clinic' });
    fireEvent.click(screen.getByRole('button', { name: 'Take a ticket' }));
    fireEvent.click(screen.getByRole('button', { name: 'Check-up' }));

    for (const input of container.querySelectorAll('input')) {
      const id = input.getAttribute('id')!;
      expect(container.querySelector(`label[for="${id}"]`)).toBeTruthy();
      expect(input.tabIndex).toBeGreaterThanOrEqual(0);
    }
    for (const button of container.querySelectorAll('button')) {
      const name = `${button.textContent ?? ''}${button.getAttribute('aria-label') ?? ''}`.trim();
      expect(name.length).toBeGreaterThan(0);
      expect(button.getAttribute('type')).toBe('button');
      expect(button.className).toContain('touch-button');
    }
    expect(container.querySelectorAll('[role="button"]:not(button)').length).toBe(0);
  });

  it('keeps staff queue controls native, labelled, and keyboard reachable', () => {
    const user: StaffUser = {
      id: 1,
      username: 'recep',
      displayName: 'Recep User',
      role: 'receptionist',
    };
    const snapshot: QueueSnapshot = {
      revision: 1,
      waiting: [
        {
          id: 1,
          day: '2026-12-30',
          number: '1',
          type: 'walk_in',
          priority: 'standard',
          urgentReason: null,
          visitReason: 'Consultation',
          petName: 'Luna',
          ownerName: 'Maria',
          status: 'waiting',
          roomId: null,
          roomName: null,
          appointmentCode: null,
          recallCount: 0,
          createdAt: '2026-12-30T01:00:00.000Z',
          calledAt: null,
          waitMinutes: 5,
        },
      ],
      onHold: [],
      inService: [],
      rooms: [{ id: 1, name: 'Room 1', active: true, activeTickets: [] }],
      waitingCount: 1,
    };
    const { container } = render(
      <QueueBoard
        snapshot={snapshot}
        user={user}
        selectedTicketId={null}
        onSelectTicket={() => undefined}
        onChanged={() => undefined}
        onOpenAddWalkIn={() => undefined}
      />,
    );
    expect(container.querySelectorAll('[role="button"]:not(button)').length).toBe(0);
    for (const el of container.querySelectorAll<HTMLElement>('button, input, select')) {
      expect(el.tabIndex).toBeGreaterThanOrEqual(0);
      const name = `${el.getAttribute('aria-label') ?? ''}${el.textContent ?? ''}`.trim();
      expect(name.length).toBeGreaterThan(0);
    }
  });
});
