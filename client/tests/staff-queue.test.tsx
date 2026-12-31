import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AddWalkInForm } from '../src/staff/AddWalkInForm.tsx';
import { AppointmentsToday } from '../src/staff/AppointmentsPanel.tsx';
import { History } from '../src/staff/History.tsx';
import { OccupiedRoomDialog } from '../src/staff/OccupiedRoomDialog.tsx';
import { QueueBoard } from '../src/staff/QueueBoard.tsx';
import { StaffApp } from '../src/staff/StaffApp.tsx';
import { TicketDetail } from '../src/staff/TicketDetail.tsx';
import type {
  QueueSnapshot,
  StaffUser,
  TicketDetailResponse,
  TicketSummary,
} from '../src/staff/types.ts';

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

const recep: StaffUser = {
  id: 1,
  username: 'recep',
  displayName: 'Recep User',
  role: 'receptionist',
};
const clinical: StaffUser = {
  id: 2,
  username: 'clin',
  displayName: 'Clinical User',
  role: 'clinical',
};

function summary(overrides: Partial<TicketSummary> = {}): TicketSummary {
  return {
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
    ...overrides,
  };
}

function snapshot(overrides: Partial<QueueSnapshot> = {}): QueueSnapshot {
  return {
    revision: 1,
    waiting: [summary()],
    onHold: [],
    inService: [],
    rooms: [{ id: 1, name: 'Room 1', active: true, activeTickets: [] }],
    waitingCount: 1,
    ...overrides,
  };
}

function detailResponse(status: TicketSummary['status'], events: unknown[]): TicketDetailResponse {
  return {
    ticket: summary({
      id: 7,
      number: '7',
      petName: 'Luna',
      status,
      waitMinutes: status === 'waiting' ? 5 : null,
    }),
    events: events as TicketDetailResponse['events'],
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('StaffApp sign-in and roles', () => {
  it('signs in, shows the console, throttles bad credentials via error, and signs out', async () => {
    let loggedIn = false;
    installFetch((url, init) => {
      if (url === '/api/auth/me') {
        return loggedIn
          ? { body: { user: { id: 1, username: 'recep', displayName: 'Recep User', role: 'receptionist' } } }
          : { status: 401, body: { error: { code: 'UNAUTHENTICATED', message: 'Sign in required' } } };
      }
      if (url === '/api/auth/login' && init?.method === 'POST') {
        const body = JSON.parse(String(init.body)) as { password?: string };
        if (body.password === 'password123') {
          loggedIn = true;
          return { body: { user: { id: 1, username: 'recep', displayName: 'Recep User', role: 'receptionist' } } };
        }
        return {
          status: 401,
          body: { error: { code: 'INVALID_CREDENTIALS', message: 'Invalid username or password' } },
        };
      }
      if (url === '/api/auth/logout') {
        loggedIn = false;
        return { status: 204 };
      }
      if (url === '/api/queue') return { body: snapshot() };
      if (url === '/api/tickets') return { body: { tickets: [] } };
      return { status: 404, body: { error: { code: 'NOT_FOUND', message: 'not found' } } };
    });

    render(<StaffApp />);
    expect(await screen.findByRole('heading', { name: 'Staff sign in' })).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'recep' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'wrongpass' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Invalid username or password');

    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'password123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('heading', { name: 'Staff console' })).toBeTruthy();
    expect(screen.getByText(/Recep User/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(await screen.findByRole('heading', { name: 'Staff sign in' })).toBeTruthy();
  });

  it('shows add-walk-in only for roles allowed to add walk-ins', async () => {
    installFetch((url) => {
      if (url === '/api/auth/me') return { body: { user: clinical } };
      if (url === '/api/queue') return { body: snapshot({ waiting: [], waitingCount: 0 }) };
      if (url === '/api/tickets') return { body: { tickets: [] } };
      return { status: 404, body: {} };
    });
    render(<StaffApp />);
    await screen.findByRole('heading', { name: 'Staff console' });
    expect(screen.queryByRole('button', { name: 'Add walk-in' })).toBeNull();
  });

  it('opens the full ticket history from the day history list', async () => {
    installFetch((url) => {
      if (url === '/api/auth/me') return { body: { user: recep } };
      if (url === '/api/queue') return { body: snapshot({ waiting: [], waitingCount: 0 }) };
      if (url === '/api/tickets') {
        return {
          body: { tickets: [summary({ id: 1, number: '1', petName: 'Luna', status: 'completed' })] },
        };
      }
      if (url === '/api/tickets/1') {
        return {
          body: {
            ticket: summary({ id: 1, number: '1', petName: 'Luna', status: 'completed' }),
            events: [
              {
                id: 1,
                action: 'completed',
                fromStatus: 'in_service',
                toStatus: 'completed',
                roomName: 'Room 1',
                actorName: 'Recep User',
                note: null,
                createdAt: '2026-12-30T02:00:00.000Z',
              },
            ],
          },
        };
      }
      if (url === '/api/clinic/timezone') return { body: { timezone: 'UTC' } };
      return { status: 404, body: {} };
    });
    render(<StaffApp />);
    await screen.findByRole('heading', { name: 'Staff console' });
    const history = await screen.findByRole('region', { name: "Today's tickets" });
    fireEvent.click(
      await within(history).findByRole('button', { name: 'History 1 Luna' }),
    );
    const detail = await screen.findByRole('region', { name: 'Ticket details' });
    expect(await within(detail).findByRole('heading', { name: 'Ticket 1' })).toBeTruthy();
    expect(await within(detail).findByText(/Completed → Completed/)).toBeTruthy();
  });

  it('refetches the queue when a live revision arrives', async () => {
    const instances = stubEventSource();
    const fetchMock = installFetch((url) => {
      if (url === '/api/auth/me') return { body: { user: recep } };
      if (url === '/api/queue') return { body: snapshot() };
      if (url === '/api/tickets') return { body: { tickets: [] } };
      return { status: 404, body: {} };
    });
    render(<StaffApp />);
    await screen.findByRole('heading', { name: 'Staff console' });
    const queueCalls = () =>
      fetchMock.mock.calls.filter(([url]) => String(url) === '/api/queue').length;
    expect(queueCalls()).toBe(1);

    const es = instances[0]!;
    act(() => {
      es.dispatch('open');
      es.dispatch('revision', { revision: 2 });
    });
    await waitFor(() => expect(queueCalls()).toBe(2));
  });
});

describe('QueueBoard', () => {
  const noop = () => undefined;

  it('renders waiting tickets in order and selects a ticket', () => {
    const onSelectTicket = vi.fn();
    render(
      <QueueBoard
        snapshot={snapshot({
          waiting: [
            summary({ id: 1, number: '1', petName: 'Luna', waitMinutes: 12 }),
            summary({
              id: 2,
              number: '2',
              petName: 'Milo',
              ownerName: 'Ana',
              visitReason: 'Check-up',
              type: 'appointment',
              appointmentCode: 'APT-2',
              waitMinutes: 0,
            }),
          ],
          waitingCount: 2,
        })}
        user={recep}
        selectedTicketId={null}
        onSelectTicket={onSelectTicket}
        onChanged={noop}
        onOpenAddWalkIn={noop}
      />,
    );
    const buttons = screen.getAllByRole('button', { name: /^Ticket \d+ (Luna|Milo)$/ });
    expect(buttons.map((b) => b.getAttribute('aria-label'))).toEqual(['Ticket 1 Luna', 'Ticket 2 Milo']);
    const descId = buttons[0]!.getAttribute('aria-describedby')!;
    expect(document.getElementById(descId)?.textContent).toContain('Maria · Consultation');
    expect(buttons[0]!.textContent).toContain('Maria · Consultation · Waited 12 min · Waiting');
    expect(buttons[1]!.textContent).toContain(
      'Ana · Check-up · Appointment · Waited 0 min · Waiting',
    );
    fireEvent.click(buttons[1]!);
    expect(onSelectTicket).toHaveBeenCalledWith(2);
    expect(screen.getByRole('button', { name: 'Add walk-in' })).toBeTruthy();
  });

  it('shows an empty-queue state and disables Call next', () => {
    render(
      <QueueBoard
        snapshot={snapshot({ waiting: [], waitingCount: 0 })}
        user={recep}
        selectedTicketId={null}
        onSelectTicket={noop}
        onChanged={noop}
        onOpenAddWalkIn={noop}
      />,
    );
    expect(screen.getByText('No one is waiting.')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Call next' }) as HTMLButtonElement).disabled).toBe(
      true,
    );
  });

  it('calls next with the chosen room and confirms an occupied room', async () => {
    const bodies: Array<Record<string, unknown>> = [];
    installFetch((url, init) => {
      if (url === '/api/queue/call-next' && init?.method === 'POST') {
        const body = JSON.parse(String(init.body)) as Record<string, unknown>;
        bodies.push(body);
        if (bodies.length === 1) {
          return {
            status: 409,
            body: {
              error: {
                code: 'ROOM_OCCUPIED',
                message: 'Room 1 already has tickets',
                details: {
                  room: { id: 1, name: 'Room 1' },
                  activeTickets: [{ id: 5, number: '5', petName: 'Luna', status: 'called' }],
                },
              },
            },
          };
        }
        return { body: { ticket: summary({ id: 2, number: '2', status: 'called', roomId: 1, roomName: 'Room 1' }) } };
      }
      return { status: 404, body: {} };
    });
    const onChanged = vi.fn();
    render(
      <QueueBoard
        snapshot={snapshot({
          waiting: [summary({ id: 2, number: '2', petName: 'Milo' })],
          waitingCount: 1,
          rooms: [
            {
              id: 1,
              name: 'Room 1',
              active: true,
              activeTickets: [{ id: 5, number: '5', petName: 'Luna', status: 'called' }],
            },
          ],
        })}
        user={recep}
        selectedTicketId={null}
        onSelectTicket={noop}
        onChanged={onChanged}
        onOpenAddWalkIn={noop}
      />,
    );

    expect((screen.getByLabelText('Room') as HTMLSelectElement).value).toBe('1');
    fireEvent.click(screen.getByRole('button', { name: 'Call next' }));

    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toContain('Room 1');
    expect(dialog.textContent).toContain('Ticket 5 · Luna (Called)');
    expect(bodies[0]).toEqual({ roomId: 1 });

    fireEvent.click(within(dialog).getByRole('button', { name: 'Call anyway' }));
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
    expect(bodies[1]).toEqual({ roomId: 1, confirmOccupied: true });
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('AddWalkInForm', () => {
  it('validates and submits a new walk-in ticket', async () => {
    const bodies: Array<Record<string, unknown>> = [];
    installFetch((url, init) => {
      if (url === '/api/tickets' && init?.method === 'POST') {
        bodies.push(JSON.parse(String(init.body)));
        return { status: 201, body: { ticket: summary({ id: 9, number: '9' }) } };
      }
      return { status: 404, body: {} };
    });
    const onCreated = vi.fn();
    render(
      <AddWalkInForm
        reasons={[
          { id: 1, name: 'Consultation' },
          { id: 2, name: 'Check-up' },
        ]}
        onCreated={onCreated}
        onCancel={() => undefined}
      />,
    );
    fireEvent.change(screen.getByLabelText('Visit reason'), { target: { value: '2' } });
    fireEvent.change(screen.getByLabelText('Pet name'), { target: { value: 'Luna' } });
    fireEvent.change(screen.getByLabelText('Owner name'), { target: { value: 'Maria' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add to queue' }));
    await waitFor(() => expect(onCreated).toHaveBeenCalledTimes(1));
    expect(bodies[0]).toEqual({ visitReasonId: 2, petName: 'Luna', ownerName: 'Maria' });
  });

  it('disables all inputs and submits while read-only', () => {
    const fetchMock = installFetch(() => ({ status: 404, body: {} }));
    render(
      <AddWalkInForm
        reasons={[{ id: 1, name: 'Consultation' }]}
        readOnly
        onCreated={() => undefined}
        onCancel={() => undefined}
      />,
    );
    expect((screen.getByLabelText('Visit reason') as HTMLSelectElement).disabled).toBe(true);
    expect((screen.getByLabelText('Pet name') as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByLabelText('Owner name') as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'Add to queue' }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('shows server errors without closing the form', async () => {
    installFetch(() => ({
      status: 400,
      body: { error: { code: 'VALIDATION_ERROR', message: 'Invalid input', details: [] } },
    }));
    const onCreated = vi.fn();
    render(
      <AddWalkInForm
        reasons={[{ id: 1, name: 'Consultation' }]}
        onCreated={onCreated}
        onCancel={() => undefined}
      />,
    );
    fireEvent.change(screen.getByLabelText('Visit reason'), { target: { value: '1' } });
    fireEvent.change(screen.getByLabelText('Pet name'), { target: { value: 'Luna' } });
    fireEvent.change(screen.getByLabelText('Owner name'), { target: { value: 'Maria' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add to queue' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Invalid input');
    expect(onCreated).not.toHaveBeenCalled();
  });
});

describe('TicketDetail', () => {
  const events = [
    { id: 1, action: 'created', fromStatus: null, toStatus: 'waiting', roomName: null, actorName: 'Recep User', note: null, createdAt: '2026-12-30T01:00:00.000Z' },
    { id: 2, action: 'called', fromStatus: 'waiting', toStatus: 'called', roomName: 'Room 1', actorName: 'Recep User', note: null, createdAt: '2026-12-30T01:05:00.000Z' },
    { id: 3, action: 'started', fromStatus: 'called', toStatus: 'in_service', roomName: 'Room 1', actorName: 'Clinical User', note: null, createdAt: '2026-12-30T01:10:00.000Z' },
    { id: 4, action: 'completed', fromStatus: 'in_service', toStatus: 'completed', roomName: 'Room 1', actorName: 'Clinical User', note: null, createdAt: '2026-12-30T01:20:00.000Z' },
  ];

  it('renders event timestamps in the provided clinic timezone', async () => {
    installFetch((url) => {
      if (url === '/api/tickets/7') return { body: detailResponse('called', events) };
      return { status: 404, body: {} };
    });
    render(
      <TicketDetail
        ticketId={7}
        user={clinical}
        refreshKey={0}
        onChanged={() => undefined}
        timeZone="Asia/Tokyo"
      />,
    );
    expect(await screen.findByRole('heading', { name: 'Ticket 7' })).toBeTruthy();
    const firstEvent = screen.getByText(/Created → Waiting/).closest('li')!;
    const time = firstEvent.querySelector('time')!;
    expect(time.getAttribute('dateTime')).toBe('2026-12-30T01:00:00.000Z');
    expect(time.textContent).toContain('10:00');
  });

  it('shows events and role-gated action buttons for a called ticket', async () => {
    const fetches: string[] = [];
    installFetch((url, init) => {
      fetches.push(`${init?.method ?? 'GET'} ${url}`);
      if (url === '/api/tickets/7' && (init?.method ?? 'GET') === 'GET') {
        return { body: detailResponse('called', events) };
      }
      if (url === '/api/tickets/7/recall' && init?.method === 'POST') {
        return { body: { ticket: summary({ id: 7, status: 'called' }) } };
      }
      return { status: 404, body: {} };
    });
    const onChanged = vi.fn();
    const { rerender } = render(
      <TicketDetail ticketId={7} user={clinical} refreshKey={0} onChanged={onChanged} />,
    );
    expect(await screen.findByRole('heading', { name: 'Ticket 7' })).toBeTruthy();
    expect(screen.getByText('Appointment: No')).toBeTruthy();
    expect(screen.getByText('Wait: not recorded')).toBeTruthy();
    expect(screen.getByText(/Created → Waiting/)).toBeTruthy();
    expect(screen.getByText(/Called → Called · Room 1 · by Recep User/)).toBeTruthy();

    const detail = screen.getByRole('region', { name: 'Ticket details' });
    const times = [...detail.querySelectorAll('time')];
    expect(times.map((t) => t.getAttribute('dateTime'))).toEqual(
      events.map((event) => event.createdAt),
    );
    expect(times[0]!.textContent).toMatch(/\d{2}:\d{2}/);
    for (const label of ['Recall', 'Visitor arrived: start service', 'Skip', 'No-show', 'Hold']) {
      expect(within(detail).getByRole('button', { name: label })).toBeTruthy();
    }
    expect(within(detail).queryByRole('button', { name: 'Cancel' })).toBeNull();

    fireEvent.click(within(detail).getByRole('button', { name: 'Recall' }));
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
    expect(fetches).toContain('POST /api/tickets/7/recall');

    rerender(<TicketDetail ticketId={7} user={recep} refreshKey={0} onChanged={onChanged} />);
    expect(await screen.findByRole('button', { name: 'Cancel' })).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Visitor arrived: start service' }),
    ).toBeTruthy();
  });

  it('shows appointment flag and wait duration for an appointment ticket', async () => {
    installFetch((url) => {
      if (url === '/api/tickets/7') {
        return {
          body: {
            ticket: summary({
              id: 7,
              number: '7',
              status: 'waiting',
              type: 'appointment',
              appointmentCode: 'APT7',
              waitMinutes: 7,
            }),
            events: [],
          },
        };
      }
      return { status: 404, body: {} };
    });
    render(<TicketDetail ticketId={7} user={recep} refreshKey={0} onChanged={() => undefined} />);
    expect(await screen.findByRole('heading', { name: 'Ticket 7' })).toBeTruthy();
    expect(screen.getByText('Appointment: Yes (APT7)')).toBeTruthy();
    expect(screen.getByText('Wait: 7 min')).toBeTruthy();
  });

  it('only lets clinical roles complete an in-service ticket', async () => {
    installFetch((url) => {
      if (url === '/api/tickets/7') return { body: detailResponse('in_service', events) };
      return { status: 404, body: {} };
    });
    const { rerender } = render(
      <TicketDetail ticketId={7} user={recep} refreshKey={0} onChanged={() => undefined} />,
    );
    await screen.findByRole('heading', { name: 'Ticket 7' });
    expect(screen.queryByRole('button', { name: 'Complete' })).toBeNull();

    rerender(<TicketDetail ticketId={7} user={clinical} refreshKey={0} onChanged={() => undefined} />);
    expect(await screen.findByRole('button', { name: 'Complete' })).toBeTruthy();
  });
});

describe('TicketDetail priority', () => {
  it('marks a waiting ticket urgent with a reason and can return it to standard', async () => {
    const posts: Array<{ url: string; body: Record<string, unknown> }> = [];
    installFetch((url, init) => {
      const method = init?.method ?? 'GET';
      if (url === '/api/tickets/7' && method === 'GET') {
        return {
          body: {
            ticket: summary({ id: 7, number: '7', status: 'waiting', priority: 'standard', urgentReason: null }),
            events: [],
          },
        };
      }
      if (url === '/api/tickets/7/priority' && method === 'POST') {
        posts.push({ url, body: JSON.parse(String(init?.body)) });
        return { body: { ticket: summary({ id: 7 }) } };
      }
      return { status: 404, body: {} };
    });
    const onChanged = vi.fn();
    const { rerender } = render(
      <TicketDetail ticketId={7} user={recep} refreshKey={0} onChanged={onChanged} />,
    );
    await screen.findByRole('heading', { name: 'Ticket 7' });
    fireEvent.change(screen.getByLabelText('Urgent reason'), {
      target: { value: 'Difficulty breathing' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Mark urgent' }));
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
    expect(posts[0]!.body).toEqual({ priority: 'urgent', reason: 'Difficulty breathing' });

    installFetch((url) => {
      if (url === '/api/tickets/7') {
        return {
          body: {
            ticket: summary({
              id: 7,
              number: '7',
              status: 'waiting',
              priority: 'urgent',
              urgentReason: 'Difficulty breathing',
            }),
            events: [],
          },
        };
      }
      if (url === '/api/tickets/7/priority') return { body: { ticket: summary({ id: 7 }) } };
      return { status: 404, body: {} };
    });
    rerender(<TicketDetail ticketId={7} user={recep} refreshKey={1} onChanged={onChanged} />);
    expect(await screen.findByRole('button', { name: 'Return to standard' })).toBeTruthy();
    expect(screen.getByText('Urgent: Difficulty breathing')).toBeTruthy();
  });
});

describe('History', () => {
  it('lists today tickets and handles the empty state', async () => {
    installFetch((url) => {
      if (url === '/api/tickets') {
        return {
          body: {
            tickets: [
              summary({ id: 1, number: '1', petName: 'Luna', status: 'completed' }),
              summary({ id: 2, number: '2', petName: 'Milo', status: 'waiting' }),
            ],
          },
        };
      }
      return { status: 404, body: {} };
    });
    const { rerender } = render(<History refreshKey={0} timeZone="Asia/Tokyo" />);
    expect(await screen.findByRole('heading', { name: "Today's tickets" })).toBeTruthy();
    expect(screen.getByText('Ticket 1 · Luna · Completed')).toBeTruthy();
    expect(screen.getByText('Ticket 2 · Milo · Waiting')).toBeTruthy();
    const row = screen.getByText('Ticket 1 · Luna · Completed').closest('li')!;
    const time = row.querySelector('time')!;
    expect(time.getAttribute('dateTime')).toBe('2026-12-30T01:00:00.000Z');
    expect(time.textContent).toContain('10:00');

    installFetch(() => ({ body: { tickets: [] } }));
    rerender(<History refreshKey={1} />);
    expect(await screen.findByText('No tickets today.')).toBeTruthy();
  });

  it('shows a retry instead of an empty day when history fails to load', async () => {
    let fail = true;
    installFetch((url) => {
      if (url === '/api/tickets') {
        if (fail) return { status: 500, body: { error: { code: 'INTERNAL_ERROR', message: 'Unavailable' } } };
        return { body: { tickets: [summary({ id: 1, number: 'C01', petName: 'Luna', status: 'waiting' })] } };
      }
      return { status: 404, body: {} };
    });
    render(<History refreshKey={0} />);
    expect((await screen.findByRole('alert')).textContent).toContain('Could not load today’s tickets.');
    expect(screen.queryByText('No tickets today.')).toBeNull();
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Ticket C01 · Luna · Waiting')).toBeTruthy();
  });

  it('opens a ticket detail when a history row is selected', async () => {
    installFetch((url) => {
      if (url === '/api/tickets') {
        return {
          body: {
            tickets: [summary({ id: 3, number: '3', petName: 'Milo', status: 'no_show' })],
          },
        };
      }
      return { status: 404, body: {} };
    });
    const onSelectTicket = vi.fn();
    render(<History refreshKey={0} onSelectTicket={onSelectTicket} />);
    expect(await screen.findByText('Ticket 3 · Milo · No-show')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'History 3 Milo' }));
    expect(onSelectTicket).toHaveBeenCalledWith(3);
  });
});

describe('OccupiedRoomDialog', () => {
  it('disables confirmation while read-only', () => {
    const onConfirm = vi.fn();
    render(
      <OccupiedRoomDialog
        roomName="Room 1"
        activeTickets={[{ id: 5, number: '5', petName: 'Luna', status: 'called' }]}
        onConfirm={onConfirm}
        onCancel={() => undefined}
        readOnly
      />,
    );
    expect((screen.getByRole('button', { name: 'Call anyway' }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Call anyway' }));
    expect(onConfirm).not.toHaveBeenCalled();
  });
});


describe('AppointmentsToday strip', () => {
  it('shows only today’s bookings with a booked count', async () => {
    const today = new Date().toISOString();
    installFetch((url) =>
      url === '/api/appointments'
        ? {
            body: {
              appointments: [
                {
                  id: 1,
                  code: 'APT1',
                  scheduledAt: '2026-01-01T09:00:00.000Z',
                  phone: null,
                  petName: 'Old',
                  ownerName: 'A',
                  visitReason: 'Check-up',
                  status: 'booked',
                  ticketId: null,
                },
                {
                  id: 2,
                  code: 'APT2',
                  scheduledAt: today,
                  phone: null,
                  petName: 'Luna',
                  ownerName: 'Maria',
                  visitReason: 'Check-up',
                  status: 'booked',
                  ticketId: null,
                },
                {
                  id: 3,
                  code: 'APT3',
                  scheduledAt: today,
                  phone: null,
                  petName: 'Milo',
                  ownerName: 'Sam',
                  visitReason: 'Grooming',
                  status: 'cancelled',
                  ticketId: null,
                },
              ],
            },
          }
        : { status: 404, body: {} },
    );
    render(<AppointmentsToday />);
    expect(await screen.findByText(/Luna · Check-up/)).toBeTruthy();
    expect(screen.getByText('1 booked')).toBeTruthy();
    expect(screen.queryByText(/Old/)).toBeNull();
  });
});

describe('QueueBoard called rows', () => {
  it('shows the full record meta and wait for a called ticket', () => {
    const noop = () => undefined;
    render(
      <QueueBoard
        snapshot={snapshot({
          waiting: [],
          waitingCount: 0,
          rooms: [
            {
              id: 1,
              name: 'Room 1',
              active: true,
              activeTickets: [
                {
                  id: 9,
                  number: 'C04',
                  petName: 'Milo',
                  status: 'called',
                  ownerName: 'Sam Patel',
                  visitReason: 'Check-up',
                  type: 'appointment',
                  priority: 'standard',
                  waitMinutes: 7,
                },
              ],
            },
          ],
        })}
        user={recep}
        selectedTicketId={null}
        onSelectTicket={noop}
        onChanged={noop}
        onOpenAddWalkIn={noop}
      />,
    );
    const button = screen.getByRole('button', { name: 'Ticket C04 Milo' });
    expect(button.textContent).toContain(
      'Sam Patel · Check-up · Appointment · Waited 7 min · Called',
    );
  });
});
