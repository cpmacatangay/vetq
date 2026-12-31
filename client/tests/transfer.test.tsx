import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TransferDialog } from '../src/staff/TransferDialog.tsx';
import type { RoomWithActive } from '../src/staff/types.ts';

interface MockReply {
  status?: number;
  body?: unknown;
}
type Handler = (url: string, init?: RequestInit) => MockReply | Promise<MockReply>;

interface Call {
  url: string;
  method: string;
  body?: Record<string, unknown>;
}

function installFetch(handler: Handler) {
  const calls: Call[] = [];
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : undefined;
    calls.push({ url, method, body });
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

const rooms: RoomWithActive[] = [
  {
    id: 1,
    name: 'Room 1',
    active: true,
    activeTickets: [{ id: 7, number: '7', petName: 'Luna', status: 'called' }],
  },
  { id: 2, name: 'Room 2', active: true, activeTickets: [] },
  { id: 3, name: 'Old Room', active: false, activeTickets: [] },
];

afterEach(() => {
  vi.unstubAllGlobals();
});

function renderDialog(overrides: Partial<Parameters<typeof TransferDialog>[0]> = {}) {
  const onTransferred = vi.fn();
  const onClose = vi.fn();
  render(
    <TransferDialog
      ticketId={7}
      ticketNumber="7"
      currentRoomId={1}
      rooms={rooms}
      onTransferred={onTransferred}
      onClose={onClose}
      {...overrides}
    />,
  );
  return { onTransferred, onClose };
}

describe('TransferDialog', () => {
  it('offers only other active rooms and transfers the ticket', async () => {
    const { calls } = installFetch(() => ({ body: { ticket: { id: 7, roomId: 2 } } }));
    const { onTransferred, onClose } = renderDialog();

    const select = screen.getByLabelText('Transfer to');
    expect(within(select).getByRole('option', { name: 'Room 2' })).toBeTruthy();
    expect(screen.queryByRole('option', { name: 'Room 1' })).toBeNull();
    expect(screen.queryByRole('option', { name: 'Old Room' })).toBeNull();
    expect((screen.getByRole('button', { name: 'Transfer' }) as HTMLButtonElement).disabled).toBe(
      true,
    );

    fireEvent.change(select, { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Transfer' }));
    await waitFor(() => expect(onTransferred).toHaveBeenCalledTimes(1));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toEqual({ url: '/api/tickets/7/transfer', method: 'POST', body: { roomId: 2 } });
  });

  it('warns on an occupied target and retries with confirmOccupied', async () => {
    const { calls } = installFetch((url, init) => {
      const body = JSON.parse(String(init?.body)) as { confirmOccupied?: boolean };
      if (!body.confirmOccupied) {
        return {
          status: 409,
          body: {
            error: {
              code: 'ROOM_OCCUPIED',
              message: 'Room 2 already has tickets',
              details: {
                room: { id: 2, name: 'Room 2' },
                activeTickets: [{ id: 5, number: '5', petName: 'Milo', status: 'in_service' }],
              },
            },
          },
        };
      }
      return { body: { ticket: { id: 7, roomId: 2 } } };
    });
    const { onTransferred, onClose } = renderDialog();

    fireEvent.change(screen.getByLabelText('Transfer to'), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Transfer' }));
    expect(await screen.findByText('Room 2 already has tickets:')).toBeTruthy();
    expect(screen.getByText('Ticket 5 · Milo (In service)')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Transfer anyway' }));
    await waitFor(() => expect(onTransferred).toHaveBeenCalledTimes(1));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(calls.map((c) => c.body)).toEqual([
      { roomId: 2 },
      { roomId: 2, confirmOccupied: true },
    ]);
  });

  it('cancelling the occupied warning leaves the ticket unchanged', async () => {
    const { calls } = installFetch(() => ({
      status: 409,
      body: {
        error: {
          code: 'ROOM_OCCUPIED',
          message: 'Room 2 already has tickets',
          details: {
            room: { id: 2, name: 'Room 2' },
            activeTickets: [{ id: 5, number: '5', petName: 'Milo', status: 'called' }],
          },
        },
      },
    }));
    const { onTransferred, onClose } = renderDialog();

    fireEvent.change(screen.getByLabelText('Transfer to'), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Transfer' }));
    expect(await screen.findByText('Room 2 already has tickets:')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onTransferred).not.toHaveBeenCalled();
    expect(calls).toHaveLength(1);
  });

  it('disables transfer actions while read-only', () => {
    const { calls } = installFetch(() => ({ body: { ticket: { id: 7, roomId: 2 } } }));
    const { onTransferred } = renderDialog({ readOnly: true });
    expect((screen.getByLabelText('Transfer to') as HTMLSelectElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'Transfer' }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Transfer' }));
    expect(onTransferred).not.toHaveBeenCalled();
    expect(calls).toHaveLength(0);
  });

  it('shows server errors without completing the transfer', async () => {
    installFetch(() => ({
      status: 400,
      body: { error: { code: 'VALIDATION_ERROR', message: 'Invalid input', details: [] } },
    }));
    const { onTransferred } = renderDialog();

    fireEvent.change(screen.getByLabelText('Transfer to'), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Transfer' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Invalid input');
    expect(onTransferred).not.toHaveBeenCalled();
  });

  it('focuses its first control, traps Tab and closes on Escape', () => {
    installFetch(() => ({ body: { ticket: { id: 7, roomId: 2 } } }));
    const { onClose } = renderDialog();

    expect(document.activeElement).toBe(screen.getByLabelText('Transfer to'));
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
