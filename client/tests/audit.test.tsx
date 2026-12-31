import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuditPage } from '../src/admin/AuditPage.tsx';

interface MockReply {
  status?: number;
  body?: unknown;
}
interface Call {
  url: string;
  method: string;
  body?: unknown;
}

interface Entry {
  id: number;
  actorName: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  details: unknown;
  createdAt: string;
}

function installFetch(handler: (call: Call) => MockReply | Promise<MockReply>) {
  const calls: Call[] = [];
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    const call = { url, method, body };
    calls.push(call);
    const reply = await handler(call);
    const status = reply.status ?? 200;
    return {
      ok: status >= 200 && status < 300,
      status,
      text: async () => (reply.body === undefined ? '' : JSON.stringify(reply.body)),
    };
  });
  vi.stubGlobal('fetch', fetchMock);
  return calls;
}

const sampleEntry: Entry = {
  id: 1,
  actorName: 'Admin User',
  action: 'ticket_called',
  entityType: 'ticket',
  entityId: '7',
  details: { number: '7' },
  createdAt: '2026-12-30T02:00:00.000Z',
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('AuditPage', () => {
  it('lists entries, applies filters, and paginates', async () => {
    const calls = installFetch((call) => {
      if (call.url.startsWith('/api/admin/audit-log?')) {
        return { body: { entries: [sampleEntry], total: 120 } };
      }
      return { status: 404, body: {} };
    });
    render(<AuditPage timeZone="Asia/Manila" />);
    expect(await screen.findByText(/Ticket called · ticket 7/)).toBeTruthy();
    expect(screen.getByText(/Admin User/)).toBeTruthy();
    const time = document.querySelector('time')!;
    expect(time.getAttribute('dateTime')).toBe('2026-12-30T02:00:00.000Z');
    expect(time.textContent).toContain('10:00');
    expect(screen.queryByText(/2026-12-30T02:00:00\.000Z/)).toBeNull();
    expect(screen.getByText('Showing 1 of 120')).toBeTruthy();

    const auditGets = () =>
      calls.filter((call) => call.method === 'GET' && call.url.startsWith('/api/admin/audit-log?'));
    const paramsOf = (url: string) => new URL(url, 'http://localhost').searchParams;
    expect(paramsOf(auditGets()[0]!.url).get('limit')).toBe('50');
    expect(paramsOf(auditGets()[0]!.url).get('offset')).toBe('0');
    expect((screen.getByRole('button', { name: 'Previous page' }) as HTMLButtonElement).disabled).toBe(
      true,
    );

    fireEvent.change(screen.getByLabelText('Action'), { target: { value: 'ticket_skipped' } });
    fireEvent.change(screen.getByLabelText('Actor ID'), { target: { value: '2' } });
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-12-01' } });
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '2026-12-31' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply filters' }));

    await waitFor(() => {
      const last = paramsOf(auditGets().at(-1)!.url);
      expect(last.get('action')).toBe('ticket_skipped');
      expect(last.get('actorId')).toBe('2');
      expect(last.get('from')).toBe('2026-12-01');
      expect(last.get('to')).toBe('2026-12-31');
      expect(last.get('offset')).toBe('0');
    });

    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
    await waitFor(() => expect(paramsOf(auditGets().at(-1)!.url).get('offset')).toBe('50'));
    const previous = screen.getByRole('button', { name: 'Previous page' }) as HTMLButtonElement;
    expect(previous.disabled).toBe(false);
    fireEvent.click(previous);
    await waitFor(() => expect(paramsOf(auditGets().at(-1)!.url).get('offset')).toBe('0'));
  });

  it('requires confirmation before deleting a ticket or purging history', async () => {
    const calls = installFetch((call) => {
      if (call.url.startsWith('/api/admin/audit-log?')) {
        return { body: { entries: [sampleEntry], total: 1 } };
      }
      if (call.method === 'DELETE' && call.url === '/api/admin/tickets/7?confirm=true') {
        return { body: { deleted: 1 } };
      }
      if (call.method === 'POST' && call.url === '/api/admin/tickets/purge') {
        return { body: { deleted: 3 } };
      }
      return { status: 404, body: {} };
    });
    render(<AuditPage />);
    await screen.findByText(/Ticket called · ticket 7/);
    const auditGets = () =>
      calls.filter((call) => call.method === 'GET' && call.url.startsWith('/api/admin/audit-log?'));
    expect(auditGets()).toHaveLength(1);

    const section = screen.getByRole('region', { name: 'Delete ticket history' });
    const deleteButton = within(section).getByRole('button', {
      name: 'Delete ticket',
    }) as HTMLButtonElement;
    expect(deleteButton.disabled).toBe(true);

    fireEvent.change(within(section).getByLabelText('Ticket ID to delete'), {
      target: { value: '7' },
    });
    expect(deleteButton.disabled).toBe(true);
    fireEvent.click(within(section).getByLabelText('I confirm deleting this ticket history'));
    expect(deleteButton.disabled).toBe(false);
    fireEvent.click(deleteButton);

    await waitFor(() =>
      expect(calls.some((call) => call.method === 'DELETE' && call.url === '/api/admin/tickets/7?confirm=true')).toBe(
        true,
      ),
    );
    expect((await within(section).findByRole('status')).textContent).toBe('Deleted ticket 7.');
    await waitFor(() => expect(auditGets()).toHaveLength(2));

    const purgeButton = within(section).getByRole('button', {
      name: 'Purge history',
    }) as HTMLButtonElement;
    expect(purgeButton.disabled).toBe(true);
    fireEvent.change(within(section).getByLabelText('Delete tickets before'), {
      target: { value: '2026-01-01' },
    });
    fireEvent.click(within(section).getByLabelText('I confirm purging old ticket history'));
    expect(purgeButton.disabled).toBe(false);
    fireEvent.click(purgeButton);

    await waitFor(() =>
      expect(
        calls.find((call) => call.method === 'POST' && call.url === '/api/admin/tickets/purge')
          ?.body,
      ).toEqual({ beforeDate: '2026-01-01', confirm: true }),
    );
    expect(await within(section).findByText('Deleted 3 tickets.')).toBeTruthy();
  });
});
