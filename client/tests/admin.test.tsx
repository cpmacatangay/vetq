import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AdminApp } from '../src/admin/AdminApp.tsx';
import { AppointmentsPage } from '../src/admin/AppointmentsPage.tsx';
import type { AdminAppointment } from '../src/admin/types.ts';
import { ReasonsPage } from '../src/admin/ReasonsPage.tsx';
import { RoomsPage } from '../src/admin/RoomsPage.tsx';
import { SettingsPage } from '../src/admin/SettingsPage.tsx';
import { UsersPage } from '../src/admin/UsersPage.tsx';

interface MockReply {
  status?: number;
  body?: unknown;
}
type Handler = (url: string, init?: RequestInit) => MockReply | Promise<MockReply>;

interface Call {
  method: string;
  url: string;
  body?: unknown;
}

function installFetch(handler: Handler) {
  const calls: Call[] = [];
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ method, url, body });
    const reply = await handler(url, init);
    const status = reply.status ?? 200;
    return {
      ok: status >= 200 && status < 300,
      status,
      text: async () => (reply.body === undefined ? '' : JSON.stringify(reply.body)),
    };
  });
  vi.stubGlobal('fetch', fetchMock);
  return { calls, fetchMock };
}

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

describe('ReasonsPage', () => {
  it('lists reasons, adds one, toggles active, and shows server errors', async () => {
    let reasons = [
      { id: 1, name: 'Consultation', prefix: 'C', active: true, sortOrder: 1 },
      { id: 2, name: 'Grooming', prefix: 'G', active: false, sortOrder: 2 },
    ];
    let failNextPatch = false;
    const { calls } = installFetch((url, init) => {
      const method = init?.method ?? 'GET';
      const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
      if (url === '/api/admin/visit-reasons' && method === 'GET') {
        return { body: { visitReasons: reasons } };
      }
      if (url === '/api/admin/visit-reasons' && method === 'POST') {
        const created = {
          id: 3,
          name: String(body.name),
          prefix: String(body.prefix ?? 'D'),
          active: true,
          sortOrder: 0,
        };
        reasons = [...reasons, created];
        return { status: 201, body: { visitReason: created } };
      }
      if (url.startsWith('/api/admin/visit-reasons/') && method === 'PATCH') {
        if (failNextPatch) {
          return {
            status: 409,
            body: {
              error: {
                code: 'LAST_REASON',
                message: 'Cannot deactivate the last active visit reason',
              },
            },
          };
        }
        const id = Number(url.split('/').pop());
        reasons = reasons.map((r) => (r.id === id ? { ...r, ...(body as object) } : r));
        return { body: { visitReason: reasons.find((r) => r.id === id) } };
      }
      return { status: 404, body: {} };
    });

    render(<ReasonsPage />);
    expect(await screen.findByText(/Consultation · active/)).toBeTruthy();
    expect(screen.getByText(/Consultation · active · prefix C/)).toBeTruthy();

    const prefixRow = screen.getByText(/Consultation · active/).closest('li')!;
    fireEvent.change(within(prefixRow).getByLabelText('Prefix for Consultation'), {
      target: { value: 'Z' },
    });
    fireEvent.click(within(prefixRow).getByRole('button', { name: 'Save prefix' }));
    expect(await screen.findByText(/Consultation · active · prefix Z/)).toBeTruthy();
    expect(
      calls.some(
        (c) =>
          c.method === 'PATCH' &&
          c.url === '/api/admin/visit-reasons/1' &&
          JSON.stringify(c.body) === JSON.stringify({ prefix: 'Z' }),
      ),
    ).toBe(true);

    fireEvent.change(screen.getByLabelText('New reason'), { target: { value: 'Dental' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add reason' }));
    expect(await screen.findByText(/Dental · active/)).toBeTruthy();

    const consultRow = screen.getByText(/Consultation · active/).closest('li')!;
    fireEvent.click(within(consultRow).getByRole('button', { name: 'Deactivate' }));
    await waitFor(() =>
      expect(
        calls.some(
          (c) =>
            c.method === 'PATCH' &&
            c.url === '/api/admin/visit-reasons/1' &&
            JSON.stringify(c.body) === JSON.stringify({ active: false }),
        ),
      ).toBe(true),
    );
    expect(await screen.findByText(/Consultation · inactive/)).toBeTruthy();

    failNextPatch = true;
    const groomingRow = screen.getByText(/Grooming · inactive/).closest('li')!;
    fireEvent.click(within(groomingRow).getByRole('button', { name: 'Activate' }));
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Cannot deactivate the last active visit reason',
    );
  });
});

describe('RoomsPage', () => {
  it('lists rooms, adds a room, deactivates it, and shows guard errors', async () => {
    let rooms = [{ id: 1, name: 'Room 1', type: null as string | null, active: true, sortOrder: 1 }];
    let failNextPatch = false;
    const { calls } = installFetch((url, init) => {
      const method = init?.method ?? 'GET';
      const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
      if (url === '/api/admin/rooms' && method === 'GET') return { body: { rooms } };
      if (url === '/api/admin/rooms' && method === 'POST') {
        const created = { id: 2, name: String(body.name), type: (body.type as string | null) ?? null, active: true, sortOrder: 0 };
        rooms = [...rooms, created];
        return { status: 201, body: { room: created } };
      }
      if (url.startsWith('/api/admin/rooms/') && method === 'PATCH') {
        if (failNextPatch) {
          return {
            status: 409,
            body: { error: { code: 'LAST_ROOM', message: 'Cannot deactivate the last active room/counter' } },
          };
        }
        const id = Number(url.split('/').pop());
        rooms = rooms.map((r) => (r.id === id ? { ...r, ...(body as object) } : r));
        return { body: { room: rooms.find((r) => r.id === id) } };
      }
      return { status: 404, body: {} };
    });
    render(<RoomsPage />);
    expect(await screen.findByText(/Room 1 · active/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Room name'), { target: { value: 'Room 2' } });
    fireEvent.change(screen.getByLabelText('Room type (optional)'), { target: { value: 'Vaccination' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add room' }));
    expect(await screen.findByText(/Room 2 · Vaccination · active/)).toBeTruthy();

    const room2 = screen.getByText(/Room 2 · Vaccination · active/).closest('li')!;
    fireEvent.click(within(room2).getByRole('button', { name: 'Deactivate' }));
    expect(await screen.findByText(/Room 2 · Vaccination · inactive/)).toBeTruthy();
    expect(calls.some((c) => c.method === 'PATCH' && c.url === '/api/admin/rooms/2')).toBe(true);

    failNextPatch = true;
    const room1 = screen.getByText(/Room 1 · active/).closest('li')!;
    fireEvent.click(within(room1).getByRole('button', { name: 'Deactivate' }));
    expect((await screen.findByRole('alert')).textContent).toContain('last active room');
  });
});

describe('UsersPage', () => {
  it('lists users, adds a user, toggles active, and shows LAST_ADMIN errors', async () => {
    let users = [
      { id: 1, username: 'admin', displayName: 'Admin User', role: 'admin', active: true, createdAt: 'x' },
      { id: 2, username: 'recep', displayName: 'Recep User', role: 'receptionist', active: true, createdAt: 'x' },
    ];
    let failNextPatch = false;
    const { calls } = installFetch((url, init) => {
      const method = init?.method ?? 'GET';
      const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
      if (url === '/api/admin/users' && method === 'GET') return { body: { users } };
      if (url === '/api/admin/users' && method === 'POST') {
        const created = {
          id: 3,
          username: String(body.username),
          displayName: String(body.displayName),
          role: String(body.role),
          active: true,
          createdAt: 'x',
        };
        users = [...users, created];
        return { status: 201, body: { user: created } };
      }
      if (url.startsWith('/api/admin/users/') && method === 'PATCH') {
        if (failNextPatch) {
          return {
            status: 409,
            body: {
              error: {
                code: 'LAST_ADMIN',
                message: 'Cannot deactivate or demote the last active administrator',
              },
            },
          };
        }
        const id = Number(url.split('/').pop());
        users = users.map((u) => (u.id === id ? { ...u, ...(body as object) } : u));
        return { body: { user: users.find((u) => u.id === id) } };
      }
      return { status: 404, body: {} };
    });

    render(<UsersPage />);
    expect(await screen.findByText(/admin · Admin User · admin · active/)).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'tech' } });
    fireEvent.change(screen.getByLabelText('Display name'), { target: { value: 'Tech User' } });
    fireEvent.change(screen.getByLabelText('Role'), { target: { value: 'clinical' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'password123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add user' }));
    expect(await screen.findByText(/tech · Tech User · clinical · active/)).toBeTruthy();
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({
      username: 'tech',
      displayName: 'Tech User',
      role: 'clinical',
      password: 'password123',
    });

    const recepRow = screen.getByText(/recep · Recep User · receptionist · active/).closest('li')!;
    fireEvent.click(within(recepRow).getByRole('button', { name: 'Deactivate' }));
    expect(await screen.findByText(/recep · Recep User · receptionist · inactive/)).toBeTruthy();

    failNextPatch = true;
    const adminRow = screen.getByText(/admin · Admin User · admin · active/).closest('li')!;
    fireEvent.click(within(adminRow).getByRole('button', { name: 'Deactivate' }));
    expect((await screen.findByRole('alert')).textContent).toContain(
      'last active administrator',
    );
  });
});

describe('SettingsPage', () => {
  it('loads settings, edits them, and saves strings', async () => {
    let settings = {
      clinic_timezone: 'UTC',
      operating_hours_open: '08:00',
      operating_hours_close: '18:00',
      appointments_before_walkins: 'true',
      announcements_enabled: 'true',
    };
    const { calls } = installFetch((url, init) => {
      const method = init?.method ?? 'GET';
      if (url === '/api/admin/settings' && method === 'GET') return { body: { settings } };
      if (url === '/api/admin/settings' && method === 'PUT') {
        settings = (JSON.parse(String(init?.body)).settings ?? settings) as typeof settings;
        return { body: { settings } };
      }
      return { status: 404, body: {} };
    });
    render(<SettingsPage />);
    expect(((await screen.findByLabelText('Clinic timezone')) as HTMLInputElement).value).toBe('UTC');

    fireEvent.change(screen.getByLabelText('Opens at'), { target: { value: '09:00' } });
    fireEvent.click(screen.getByLabelText('Announcements enabled'));
    fireEvent.click(screen.getByRole('button', { name: 'Save settings' }));
    expect(await screen.findByText('Settings saved.')).toBeTruthy();
    expect(calls.find((c) => c.method === 'PUT')?.body).toEqual({
      settings: {
        clinic_timezone: 'UTC',
        operating_hours_open: '09:00',
        operating_hours_close: '18:00',
        appointments_before_walkins: 'true',
        announcements_enabled: 'false',
      },
    });
  });
});

describe('AppointmentsPage', () => {
  it('lists appointments, creates one, and cancels a booked appointment', async () => {
    let appointments: AdminAppointment[] = [
      {
        id: 5,
        code: 'EXIST1',
        scheduledAt: '2026-12-31T10:00:00.000Z',
        phone: '09171234567',
        petName: 'Milo',
        ownerName: 'Ana',
        visitReason: 'Consultation',
        status: 'booked',
        ticketId: null,
      },
    ];
    const { calls } = installFetch((url, init) => {
      const method = init?.method ?? 'GET';
      const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
      if (url === '/api/appointments' && method === 'GET') return { body: { appointments } };
      if (url === '/api/kiosk/bootstrap') {
        return { body: { clinicName: 'VetQ Clinic', visitReasons: [{ id: 1, name: 'Consultation' }] } };
      }
      if (url === '/api/appointments' && method === 'POST') {
        const created: AdminAppointment = {
          id: 6,
          code: body.code ? String(body.code) : 'CONAB12',
          scheduledAt: String(body.scheduledAt),
          phone: (body.phone as string | null) ?? null,
          petName: String(body.petName),
          ownerName: String(body.ownerName),
          visitReason: 'Consultation',
          status: 'booked',
          ticketId: null,
        };
        appointments = [...appointments, created];
        return { status: 201, body: { appointment: created } };
      }
      if (url.startsWith('/api/appointments/') && method === 'PATCH') {
        const id = Number(url.split('/').pop());
        appointments = appointments.map((a) =>
          a.id === id ? { ...a, status: body.status as 'cancelled' } : a,
        );
        return { body: { appointment: appointments.find((a) => a.id === id) } };
      }
      return { status: 404, body: {} };
    });

    render(<AppointmentsPage timeZone="Asia/Tokyo" />);
    expect(await screen.findByText(/EXIST1 · Milo · Booked/)).toBeTruthy();
    expect(
      screen.getByText(
        /Scheduled: 31 Dec 2026, 19:00 · Owner: Ana · Reason: Consultation · Phone: 09171234567/,
      ),
    ).toBeTruthy();
    await screen.findByRole('option', { name: 'Consultation' });

    fireEvent.change(screen.getByLabelText('Scheduled at'), {
      target: { value: '2026-12-31T10:00' },
    });
    fireEvent.change(screen.getByLabelText('Pet name'), { target: { value: 'Luna' } });
    fireEvent.change(screen.getByLabelText('Owner name'), { target: { value: 'Maria' } });
    fireEvent.change(screen.getByLabelText('Visit reason'), { target: { value: '1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add appointment' }));

    await waitFor(() => expect(calls.some((c) => c.method === 'POST')).toBe(true));
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({
      scheduledAt: '2026-12-31T01:00:00.000Z',
      petName: 'Luna',
      ownerName: 'Maria',
      visitReasonId: 1,
    });
    expect(await screen.findByText(/CONAB12 · Luna · Booked/)).toBeTruthy();

    const existing = screen.getByText(/EXIST1 · Milo · Booked/).closest('li')!;
    fireEvent.click(within(existing).getByRole('button', { name: 'Cancel appointment' }));
    expect(await screen.findByText(/EXIST1 · Milo · Cancelled/)).toBeTruthy();
    expect(
      calls.some(
        (c) =>
          c.method === 'PATCH' &&
          c.url === '/api/appointments/5' &&
          JSON.stringify(c.body) === JSON.stringify({ status: 'cancelled' }),
      ),
    ).toBe(true);
  });
});

describe('AdminApp', () => {
  it('shows its own admin sign-in page and signs in', async () => {
    const adminUser = {
      id: 1,
      username: 'admin',
      displayName: 'Admin User',
      role: 'admin',
    };
    let signedIn = false;
    installFetch((url, init) => {
      if (url === '/api/auth/me') {
        return signedIn
          ? { body: { user: adminUser } }
          : { status: 401, body: { error: { code: 'UNAUTHENTICATED', message: 'Sign in required' } } };
      }
      if (url === '/api/auth/login' && init?.method === 'POST') {
        signedIn = true;
        return { body: { user: adminUser } };
      }
      if (url === '/api/admin/rooms') return { body: { rooms: [] } };
      if (url === '/api/clinic/timezone') return { body: { timezone: 'UTC' } };
      return { status: 404, body: {} };
    });
    render(<AdminApp />);
    expect(await screen.findByRole('heading', { name: 'Admin sign in' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Staff sign in' })).toBeNull();
    expect(
      screen.getByRole('link', { name: 'Sign in to the staff console' }).getAttribute('href'),
    ).toBe('/staff');
    fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'admin' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'password123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('heading', { name: 'Admin' })).toBeTruthy();
  });

  it('blocks non-administrators with a clear message', async () => {
    installFetch((url) => {
      if (url === '/api/auth/me') {
        return {
          body: {
            user: { id: 2, username: 'clin', displayName: 'Clinical User', role: 'clinical' },
          },
        };
      }
      return { status: 404, body: {} };
    });
    render(<AdminApp />);
    expect(await screen.findByText('Administrator access is required.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Users' })).toBeNull();
    expect(
      screen.getByRole('link', { name: 'Open staff console' }).getAttribute('href'),
    ).toBe('/staff');
  });

  it('keeps the selected admin tab in the URL hash', async () => {
    installFetch((url) => {
      if (url === '/api/auth/me') {
        return {
          body: { user: { id: 1, username: 'admin', displayName: 'Admin User', role: 'admin' } },
        };
      }
      if (url === '/api/admin/rooms') return { body: { rooms: [] } };
      if (url === '/api/admin/users') return { body: { users: [] } };
      return { status: 404, body: {} };
    });
    render(<AdminApp />);
    await screen.findByRole('heading', { name: 'Admin' });
    fireEvent.click(screen.getByRole('button', { name: 'Users' }));
    expect(window.location.hash).toBe('#users');
    expect(await screen.findByRole('heading', { name: 'Users' })).toBeTruthy();
  });

  it('replaces a stuck loading state with a retry when rooms fail to load', async () => {
    let fail = true;
    installFetch((url) => {
      if (url === '/api/admin/rooms') {
        if (fail) {
          return { status: 500, body: { error: { code: 'INTERNAL_ERROR', message: 'Rooms unavailable' } } };
        }
        return { body: { rooms: [{ id: 1, name: 'Room 1', type: null, active: true }] } };
      }
      return { status: 404, body: {} };
    });
    render(<RoomsPage />);
    expect((await screen.findByRole('alert')).textContent).toContain('Rooms unavailable');
    expect(screen.queryByText('Loading…')).toBeNull();
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText(/Room 1/)).toBeTruthy();
  });

  it('shows the admin navigation for administrators', async () => {
    installFetch((url) => {
      if (url === '/api/auth/me') {
        return {
          body: { user: { id: 1, username: 'admin', displayName: 'Admin User', role: 'admin' } },
        };
      }
      if (url === '/api/admin/rooms') return { body: { rooms: [] } };
      return { status: 404, body: {} };
    });
    render(<AdminApp />);
    expect(await screen.findByRole('heading', { name: 'Admin' })).toBeTruthy();
    for (const label of ['Rooms', 'Visit reasons', 'Users', 'Settings', 'Appointments']) {
      expect(screen.getByRole('button', { name: label })).toBeTruthy();
    }
  });

  it('shows a reconnecting state and disables admin controls while disconnected', async () => {
    const instances: MockEventSource[] = [];
    class MockEventSource {
      listeners = new Map<string, Set<(ev: MessageEvent) => void>>();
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
      close() {}
      dispatch(type: string, payload?: unknown) {
        const ev = {
          data: payload === undefined ? undefined : JSON.stringify(payload),
        } as MessageEvent;
        for (const cb of [...(this.listeners.get(type) ?? [])]) cb(ev);
      }
    }
    vi.stubGlobal('EventSource', MockEventSource as unknown as typeof EventSource);
    installFetch((url) => {
      if (url === '/api/auth/me') {
        return {
          body: { user: { id: 1, username: 'admin', displayName: 'Admin User', role: 'admin' } },
        };
      }
      if (url === '/api/admin/rooms') return { body: { rooms: [] } };
      return { status: 404, body: {} };
    });
    render(<AdminApp />);
    expect(await screen.findByRole('heading', { name: 'Admin' })).toBeTruthy();
    const fieldset = document.querySelector('fieldset') as HTMLFieldSetElement;
    expect(fieldset.disabled).toBe(true);
    expect(screen.getByRole('status').textContent).toContain('Reconnecting');

    await act(async () => {
      instances[0]!.dispatch('open');
    });
    expect(screen.queryByRole('status')).toBeNull();
    expect(fieldset.disabled).toBe(false);

    act(() => {
      instances[0]!.dispatch('error');
    });
    expect(screen.getByRole('status').textContent).toContain('Reconnecting');
    expect(fieldset.disabled).toBe(true);
  });
});
