import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { KioskApp } from '../src/kiosk/KioskApp.tsx';
import { TicketIssued } from '../src/kiosk/TicketIssued.tsx';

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

const BOOTSTRAP = {
  clinicName: 'VetQ Clinic',
  visitReasons: [
    { id: 1, name: 'Consultation' },
    { id: 2, name: 'Check-up' },
  ],
};

const ISSUED = {
  ticket: {
    number: '12',
    day: '2026-12-30',
    petName: 'luna',
    position: 2,
    estimatedWait: { minMinutes: 10, maxMinutes: 15 },
  },
};

async function flushPromises(): Promise<void> {
  for (let i = 0; i < 8; i += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

function defaultHandler(overrides: { post?: Handler; status?: Handler } = {}): Handler {
  return (url, init) => {
    if (url === '/api/kiosk/bootstrap') return { body: BOOTSTRAP };
    if (url === '/api/kiosk/tickets' && init?.method === 'POST') {
      if (overrides.post) return overrides.post(url, init);
      return { status: 201, body: ISSUED };
    }
    if (url.startsWith('/api/kiosk/tickets/')) {
      if (overrides.status) return overrides.status(url, init);
      return {
        body: {
          ticket: {
            number: '12',
            status: 'waiting',
            position: 2,
            estimatedWait: { minMinutes: 10, maxMinutes: 15 },
            roomName: null,
          },
        },
      };
    }
    return { status: 404, body: { error: { code: 'NOT_FOUND', message: 'not found' } } };
  };
}

function stubEventSource() {
  const instances: MockEventSource[] = [];
  class MockEventSource {
    listeners = new Map<string, Set<(ev: MessageEvent) => void>>();
    closed = false;
    constructor(public url: string) {
      instances.push(this);
    }
    addEventListener(type: string, cb: (ev: MessageEvent) => void) {
      if (!this.listeners.has(type)) this.listeners.set(type, new Set());
      this.listeners.get(type)!.add(cb);
    }
    removeEventListener(type: string, cb: (ev: MessageEvent) => void) {
      this.listeners.get(type)?.delete(cb);
    }
    close() {
      this.closed = true;
    }
    dispatch(type: string, payload?: unknown) {
      const ev = { data: payload === undefined ? undefined : JSON.stringify(payload) } as MessageEvent;
      for (const cb of [...(this.listeners.get(type) ?? [])]) cb(ev);
    }
  }
  vi.stubGlobal('EventSource', MockEventSource as unknown as typeof EventSource);
  return instances;
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('KioskApp home', () => {
  it('shows one primary action and Check my ticket', async () => {
    installFetch(defaultHandler());
    render(<KioskApp />);
    expect(await screen.findByRole('heading', { name: 'VetQ Clinic' })).toBeTruthy();
    const take = screen.getByRole('button', { name: 'Take a ticket' });
    expect(take).toBeTruthy();
    expect(take.querySelector('svg[aria-hidden="true"]')).toBeTruthy();
    expect(take.textContent).toContain('Take a ticket');
    expect(
      screen.getByRole('button', { name: 'Check my ticket' }).querySelector('svg[aria-hidden="true"]'),
    ).toBeTruthy();
  });

  it('shows a reconnecting state and disables controls while disconnected, then recovers', async () => {
    const instances = stubEventSource();
    installFetch(defaultHandler());
    render(<KioskApp />);
    expect(await screen.findByRole('heading', { name: 'VetQ Clinic' })).toBeTruthy();
    expect(screen.getByRole('status').textContent).toContain('Reconnecting');
    expect((screen.getByRole('button', { name: 'Take a ticket' }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    expect(
      (screen.getByRole('button', { name: 'I have an appointment' }) as HTMLButtonElement).disabled,
    ).toBe(true);

    await act(async () => {
      instances[0]!.dispatch('open');
    });
    expect(screen.queryByRole('status')).toBeNull();
    expect((screen.getByRole('button', { name: 'Take a ticket' }) as HTMLButtonElement).disabled).toBe(
      false,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Take a ticket' }));
    fireEvent.click(screen.getByRole('button', { name: 'Check-up' }));
    fireEvent.change(screen.getByLabelText('Pet name'), { target: { value: 'luna' } });
    fireEvent.change(screen.getByLabelText('Owner name'), { target: { value: 'maria' } });
    act(() => {
      instances[0]!.dispatch('error');
    });
    expect(screen.getByRole('status').textContent).toContain('Reconnecting');
    expect(
      (screen.getByRole('button', { name: 'Get my ticket' }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it('shows a setup-needed message and disables ticketing when no reasons are active', async () => {
    installFetch((url) =>
      url === '/api/kiosk/bootstrap'
        ? { body: { clinicName: 'VetQ Clinic', visitReasons: [] } }
        : { status: 404, body: {} },
    );
    render(<KioskApp />);
    expect((await screen.findByRole('alert')).textContent).toContain('Setup needed');
    expect((screen.getByRole('button', { name: 'Take a ticket' }) as HTMLButtonElement).disabled).toBe(
      true,
    );
  });

  it('shows a server-unreachable message when bootstrap fails', async () => {
    installFetch(() => {
      throw new Error('offline');
    });
    render(<KioskApp />);
    expect((await screen.findByRole('alert')).textContent).toContain('cannot connect');
    expect((screen.getByRole('button', { name: 'Take a ticket' }) as HTMLButtonElement).disabled).toBe(
      true,
    );
  });
});

describe('walk-in flow', () => {
  it('issues a ticket in 3 taps outside the on-screen keyboard and shows status', async () => {
    const posts: Array<{ url: string; body: Record<string, unknown> }> = [];
    installFetch(
      defaultHandler({
        post: (url, init) => {
          posts.push({ url, body: JSON.parse(String(init?.body)) });
          return { status: 201, body: ISSUED };
        },
      }),
    );
    render(<KioskApp />);
    await screen.findByRole('heading', { name: 'VetQ Clinic' });

    fireEvent.click(screen.getByRole('button', { name: 'Take a ticket' })); // tap 1
    for (const button of screen.getAllByRole('button')) {
      expect(button.querySelector('svg[aria-hidden="true"]')).toBeTruthy();
    }
    fireEvent.click(screen.getByRole('button', { name: 'Check-up' })); // tap 2
    expect(screen.getByLabelText('Pet name')).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Get my ticket' }).querySelector('svg[aria-hidden="true"]'),
    ).toBeTruthy();

    for (const ch of 'luna') fireEvent.click(screen.getByRole('button', { name: `key ${ch}` }));
    fireEvent.click(screen.getByRole('button', { name: 'Next field' }));
    for (const ch of 'maria') fireEvent.click(screen.getByRole('button', { name: `key ${ch}` }));

    expect((screen.getByLabelText('Pet name') as HTMLInputElement).value).toBe('luna');
    expect((screen.getByLabelText('Owner name') as HTMLInputElement).value).toBe('maria');

    fireEvent.click(screen.getByRole('button', { name: 'Get my ticket' })); // tap 3

    expect(await screen.findByRole('heading', { name: 'Ticket 12' })).toBeTruthy();
    expect(screen.getByText('Position 2')).toBeTruthy();
    expect(screen.getByText('Estimated wait: 10–15 min')).toBeTruthy();
    expect(posts).toHaveLength(1);
    expect(posts[0]!.url).toBe('/api/kiosk/tickets');
    expect(posts[0]!.body).toMatchObject({
      visitReasonId: 2,
      petName: 'luna',
      ownerName: 'maria',
    });
    expect(String(posts[0]!.body.requestId)).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
  });

  it('discards the session on cancel without sending a ticket request', async () => {
    const fetchMock = installFetch(defaultHandler());
    render(<KioskApp />);
    await screen.findByRole('heading', { name: 'VetQ Clinic' });
    fireEvent.click(screen.getByRole('button', { name: 'Take a ticket' }));
    fireEvent.click(screen.getByRole('button', { name: 'Check-up' }));
    fireEvent.change(screen.getByLabelText('Pet name'), { target: { value: 'luna' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(screen.getByRole('button', { name: 'Take a ticket' })).toBeTruthy();
    expect(screen.queryByLabelText('Pet name')).toBeNull();
    const postCalls = fetchMock.mock.calls.filter(
      ([, init]) => (init as RequestInit | undefined)?.method === 'POST',
    );
    expect(postCalls).toHaveLength(0);
  });

  it('returns to the visit reason step with names kept when going back', async () => {
    installFetch(defaultHandler());
    render(<KioskApp />);
    await screen.findByRole('heading', { name: 'VetQ Clinic' });
    fireEvent.click(screen.getByRole('button', { name: 'Take a ticket' }));
    fireEvent.click(screen.getByRole('button', { name: 'Check-up' }));
    fireEvent.change(screen.getByLabelText('Pet name'), { target: { value: 'luna' } });
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('heading', { name: 'What brings you in?' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Check-up' }));
    expect((screen.getByLabelText('Pet name') as HTMLInputElement).value).toBe('luna');
  });

  it('returns to home after 60 seconds of inactivity', async () => {
    vi.useFakeTimers();
    installFetch(defaultHandler());
    render(<KioskApp />);
    await flushPromises();
    fireEvent.click(screen.getByRole('button', { name: 'Take a ticket' }));
    fireEvent.click(screen.getByRole('button', { name: 'Check-up' }));
    expect(screen.getByLabelText('Pet name')).toBeTruthy();

    act(() => {
      vi.advanceTimersByTime(60_000);
    });

    expect(screen.getByRole('button', { name: 'Take a ticket' })).toBeTruthy();
    expect(screen.queryByLabelText('Pet name')).toBeNull();
  });

  it('submits only once when confirm is triggered repeatedly', async () => {
    let release!: (reply: MockReply) => void;
    const pending = new Promise<MockReply>((resolve) => {
      release = resolve;
    });
    const posts: Array<Record<string, unknown>> = [];
    installFetch(
      defaultHandler({
        post: (_url, init) => {
          posts.push(JSON.parse(String(init?.body)));
          return pending;
        },
      }),
    );
    render(<KioskApp />);
    await screen.findByRole('heading', { name: 'VetQ Clinic' });
    fireEvent.click(screen.getByRole('button', { name: 'Take a ticket' }));
    fireEvent.click(screen.getByRole('button', { name: 'Check-up' }));
    fireEvent.change(screen.getByLabelText('Pet name'), { target: { value: 'luna' } });
    fireEvent.change(screen.getByLabelText('Owner name'), { target: { value: 'maria' } });

    const confirm = screen.getByRole('button', { name: 'Get my ticket' });
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    expect(posts).toHaveLength(1);
    const busy = screen.getByRole('button', { name: 'Get my ticket' }) as HTMLButtonElement;
    expect(busy.disabled).toBe(true);
    expect(busy.getAttribute('aria-busy')).toBe('true');

    await act(async () => {
      release({ status: 201, body: ISSUED });
      await pending;
    });
    expect(await screen.findByRole('heading', { name: 'Ticket 12' })).toBeTruthy();
    expect(posts).toHaveLength(1);
  });

  it('keeps the entered values and shows an error when submission fails', async () => {
    installFetch(
      defaultHandler({
        post: () => ({
          status: 500,
          body: { error: { code: 'INTERNAL_ERROR', message: 'Server unavailable, try again' } },
        }),
      }),
    );
    render(<KioskApp />);
    await screen.findByRole('heading', { name: 'VetQ Clinic' });
    fireEvent.click(screen.getByRole('button', { name: 'Take a ticket' }));
    fireEvent.click(screen.getByRole('button', { name: 'Check-up' }));
    fireEvent.change(screen.getByLabelText('Pet name'), { target: { value: 'luna' } });
    fireEvent.change(screen.getByLabelText('Owner name'), { target: { value: 'maria' } });
    fireEvent.click(screen.getByRole('button', { name: 'Get my ticket' }));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Server unavailable, try again');
    expect((screen.getByLabelText('Pet name') as HTMLInputElement).value).toBe('luna');
    expect((screen.getByLabelText('Owner name') as HTMLInputElement).value).toBe('maria');
    expect(screen.queryByRole('heading', { name: /Ticket \d+/ })).toBeNull();
  });
});

describe('Check my ticket', () => {
  it('looks up a ticket by number and shows only non-private status fields', async () => {
    const fetchMock = installFetch(
      defaultHandler({
        status: () => ({
          body: {
            ticket: {
              number: 'C01',
              status: 'waiting',
              position: 3,
              estimatedWait: { minMinutes: 15, maxMinutes: 25 },
              roomName: null,
            },
          },
        }),
      }),
    );
    render(<KioskApp />);
    await screen.findByRole('heading', { name: 'VetQ Clinic' });
    fireEvent.click(screen.getByRole('button', { name: 'Check my ticket' }));
    expect(
      screen.getByRole('button', { name: 'Check' }).querySelector('svg[aria-hidden="true"]'),
    ).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Back' }).querySelector('svg[aria-hidden="true"]'),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'letter C' }));
    fireEvent.click(screen.getByRole('button', { name: 'digit 0' }));
    fireEvent.click(screen.getByRole('button', { name: 'digit 1' }));
    expect(screen.getByTestId('keypad-display').textContent).toBe('C01');
    fireEvent.click(screen.getByRole('button', { name: 'Check' }));

    expect(await screen.findByText('Waiting')).toBeTruthy();
    expect(screen.getByText('Waiting').querySelector('svg[aria-hidden="true"]')).toBeTruthy();
    expect(screen.getByText('Position 3')).toBeTruthy();
    expect(screen.getByText('Estimated wait: 15–25 min')).toBeTruthy();
    expect(screen.queryByText('luna')).toBeNull();
    expect(screen.queryByText('Maria')).toBeNull();
    const lookup = fetchMock.mock.calls.find(([url]) => String(url) === '/api/kiosk/tickets/C01');
    expect(lookup).toBeTruthy();
  });

  it('shows a clear message for an unknown ticket number', async () => {
    installFetch(
      defaultHandler({
        status: () => ({
          status: 404,
          body: { error: { code: 'TICKET_NOT_FOUND', message: 'Ticket not found' } },
        }),
      }),
    );
    render(<KioskApp />);
    await screen.findByRole('heading', { name: 'VetQ Clinic' });
    fireEvent.click(screen.getByRole('button', { name: 'Check my ticket' }));
    fireEvent.click(screen.getByRole('button', { name: 'digit 9' }));
    fireEvent.click(screen.getByRole('button', { name: 'Check' }));
    expect(await screen.findByText('Ticket not found for today.')).toBeTruthy();
  });
});

describe('Appointment check-in', () => {
  it('checks in with an appointment code and shows the issued ticket', async () => {
    const posts: Array<{ url: string; body: Record<string, unknown> }> = [];
    installFetch((url, init) => {
      if (url === '/api/kiosk/bootstrap') return { body: BOOTSTRAP };
      if (url === '/api/kiosk/appointments/check-in' && init?.method === 'POST') {
        posts.push({ url, body: JSON.parse(String(init.body)) });
        return {
          status: 201,
          body: {
            ticket: {
              number: '5',
              day: '2026-12-30',
              petName: 'Luna',
              type: 'appointment',
              position: 1,
              estimatedWait: { minMinutes: 0, maxMinutes: 0 },
            },
          },
        };
      }
      return { status: 404, body: {} };
    });
    render(<KioskApp />);
    await screen.findByRole('heading', { name: 'VetQ Clinic' });
    fireEvent.click(screen.getByRole('button', { name: 'I have an appointment' }));
    fireEvent.change(screen.getByLabelText('Appointment code'), { target: { value: 'apt123' } });
    expect(
      screen.getByRole('button', { name: 'Check in' }).querySelector('svg[aria-hidden="true"]'),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Check in' }));
    expect(await screen.findByRole('heading', { name: 'Ticket 5' })).toBeTruthy();
    expect(posts[0]!.body).toEqual({ code: 'apt123' });
  });

  it('accepts appointment code and phone entry through the on-screen keyboard', async () => {
    const posts: Array<Record<string, unknown>> = [];
    installFetch((url, init) => {
      if (url === '/api/kiosk/bootstrap') return { body: BOOTSTRAP };
      if (url === '/api/kiosk/appointments/check-in' && init?.method === 'POST') {
        posts.push(JSON.parse(String(init.body)));
        return {
          status: 201,
          body: {
            ticket: {
              number: '5',
              day: '2026-12-30',
              petName: 'Luna',
              type: 'appointment',
              position: 1,
              estimatedWait: { minMinutes: 0, maxMinutes: 0 },
            },
          },
        };
      }
      return { status: 404, body: {} };
    });
    render(<KioskApp />);
    await screen.findByRole('heading', { name: 'VetQ Clinic' });
    fireEvent.click(screen.getByRole('button', { name: 'I have an appointment' }));
    expect(screen.getByRole('group', { name: 'On-screen keyboard' })).toBeTruthy();
    for (const ch of 'apt123') {
      fireEvent.click(screen.getByRole('button', { name: `key ${ch}` }));
    }
    expect((screen.getByLabelText('Appointment code') as HTMLInputElement).value).toBe('apt123');
    fireEvent.click(screen.getByRole('button', { name: 'Check in' }));
    expect(await screen.findByRole('heading', { name: 'Ticket 5' })).toBeTruthy();
    expect(posts[0]).toEqual({ code: 'apt123' });

    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    await screen.findByRole('heading', { name: 'VetQ Clinic' });
    fireEvent.click(screen.getByRole('button', { name: 'I have an appointment' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next field' }));
    for (const ch of '1234567') {
      fireEvent.click(screen.getByRole('button', { name: `key ${ch}` }));
    }
    expect((screen.getByLabelText('Phone number') as HTMLInputElement).value).toBe('1234567');
    fireEvent.click(screen.getByRole('button', { name: 'Check in' }));
    await waitFor(() => expect(posts).toHaveLength(2));
    expect(posts[1]).toEqual({ phone: '1234567' });
  });

  it('offers a walk-in ticket when no appointment matches', async () => {
    installFetch((url, init) => {
      if (url === '/api/kiosk/bootstrap') return { body: BOOTSTRAP };
      if (url === '/api/kiosk/appointments/check-in' && init?.method === 'POST') {
        return {
          status: 404,
          body: { error: { code: 'APPOINTMENT_NOT_FOUND', message: 'Appointment not found' } },
        };
      }
      return { status: 404, body: {} };
    });
    render(<KioskApp />);
    await screen.findByRole('heading', { name: 'VetQ Clinic' });
    fireEvent.click(screen.getByRole('button', { name: 'I have an appointment' }));
    fireEvent.change(screen.getByLabelText('Phone number'), {
      target: { value: '09171234567' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Check in' }));
    expect((await screen.findByRole('alert')).textContent).toContain('No matching appointment');
    fireEvent.click(screen.getByRole('button', { name: 'Take a walk-in ticket' }));
    expect(await screen.findByRole('button', { name: 'Check-up' })).toBeTruthy();
  });
});

describe('TicketIssued', () => {
  it('refreshes position and estimate when a live revision arrives', async () => {
    vi.useFakeTimers();
    const instances = stubEventSource();
    const fetchMock = installFetch(
      defaultHandler({
        status: () => ({
          body: {
            ticket: {
              number: '12',
              status: 'waiting',
              position: 1,
              estimatedWait: { minMinutes: 0, maxMinutes: 0 },
              roomName: null,
            },
          },
        }),
      }),
    );
    const onDone = vi.fn();
    render(
      <TicketIssued
        ticket={{
          number: '12',
          petName: 'luna',
          position: 2,
          estimatedWait: { minMinutes: 10, maxMinutes: 15 },
        }}
        onDone={onDone}
      />,
    );
    expect(screen.getByRole('heading', { name: 'Ticket 12' })).toBeTruthy();
    expect(screen.getByRole('status').textContent).toContain('Position 2');
    expect(screen.getByText('Position 2')).toBeTruthy();
    expect(screen.getByText('Estimated wait: 10–15 min')).toBeTruthy();
    expect(screen.getByText('luna')).toBeTruthy();

    const es = instances[0]!;
    act(() => {
      es.dispatch('open');
      es.dispatch('revision', { revision: 4 });
    });
    act(() => {
      vi.advanceTimersByTime(100);
    });
    await flushPromises();

    expect(fetchMock.mock.calls.some(([url]) => String(url) === '/api/kiosk/tickets/12')).toBe(true);
    expect(screen.getByText('You are next')).toBeTruthy();
    expect(screen.queryByText('Position 2')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('shows the room when the ticket is called', () => {
    installFetch(defaultHandler());
    render(
      <TicketIssued
        ticket={{
          number: '5',
          petName: 'Milo',
          position: 0,
          status: 'called',
          roomName: 'Room 2',
        }}
        onDone={() => undefined}
      />,
    );
    expect(screen.getByText('Please go to Room 2')).toBeTruthy();
    expect(
      screen.getByText('Please go to Room 2').querySelector('svg[aria-hidden="true"]'),
    ).toBeTruthy();
  });
});
