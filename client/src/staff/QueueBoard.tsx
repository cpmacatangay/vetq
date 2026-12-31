import { useState } from 'react';
import { ApiError, apiFetch } from '../api.ts';
import { ticketStatusLabel } from '../shared/labels.ts';
import { TouchButton } from '../shared/TouchButton.tsx';
import { OccupiedRoomDialog } from './OccupiedRoomDialog.tsx';
import type {
  OccupiedRoomDetails,
  QueueSnapshot,
  RoomActiveTicket,
  StaffUser,
  TicketSummary,
} from './types.ts';

export interface QueueBoardProps {
  snapshot: QueueSnapshot;
  user: StaffUser;
  selectedTicketId: number | null;
  onSelectTicket: (id: number) => void;
  onChanged: () => void;
  onOpenAddWalkIn?: () => void;
  readOnly?: boolean;
}

type TabTone = 'blue' | 'ochre' | 'red';

const PREFIX_TONES: Record<string, TabTone> = {
  A: 'ochre',
  C: 'blue',
  D: 'blue',
  E: 'red',
  G: 'ochre',
  S: 'blue',
  V: 'red',
};
const FALLBACK_TONES: TabTone[] = ['blue', 'ochre', 'red'];

function ticketPrefix(number: string): string {
  const letters = /^[A-Za-z]+/.exec(number);
  return letters ? letters[0].charAt(0).toUpperCase() : '#';
}

function prefixTone(prefix: string): TabTone {
  if (prefix === '#') return 'red';
  return PREFIX_TONES[prefix] ?? FALLBACK_TONES[(prefix.charCodeAt(0) - 65) % 3]!;
}

function waitWidth(waitMinutes: number | null, maxWait: number): number | null {
  if (waitMinutes === null) return null;
  return Math.max(6, Math.min(100, Math.round((waitMinutes / maxWait) * 100)));
}

export function QueueBoard({
  snapshot,
  user,
  selectedTicketId,
  onSelectTicket,
  onChanged,
  onOpenAddWalkIn,
  readOnly = false,
}: QueueBoardProps) {
  const [roomId, setRoomId] = useState<number | null>(null);
  const [occupied, setOccupied] = useState<OccupiedRoomDetails | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const activeRooms = snapshot.rooms.filter((room) => room.active);
  const effectiveRoomId = roomId ?? activeRooms[0]?.id ?? null;
  const calledTickets = snapshot.rooms.flatMap((room) =>
    room.activeTickets
      .filter((ticket) => ticket.status === 'called')
      .map((ticket) => ({ ticket, roomName: room.name })),
  );
  const maxWait = Math.max(
    1,
    ...[...snapshot.waiting, ...snapshot.onHold, ...snapshot.inService].map(
      (ticket) => ticket.waitMinutes ?? 0,
    ),
    ...calledTickets.map(({ ticket }) => ticket.waitMinutes ?? 0),
  );
  const canAddWalkIn = user.role === 'receptionist' || user.role === 'admin';
  const busyAll = busy;

  const runCallNext = async (confirm: boolean) => {
    if (effectiveRoomId === null || busy || readOnly) return;
    setBusy(true);
    setError(null);
    try {
      await apiFetch('/api/queue/call-next', {
        method: 'POST',
        body: JSON.stringify(
          confirm
            ? { roomId: effectiveRoomId, confirmOccupied: true }
            : { roomId: effectiveRoomId },
        ),
      });
      setOccupied(null);
      onChanged();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'ROOM_OCCUPIED' && err.details) {
        setOccupied(err.details as OccupiedRoomDetails);
      } else {
        setError(err instanceof Error ? err.message : 'Could not call the next ticket');
      }
    } finally {
      setBusy(false);
    }
  };

  const renderTicketButton = (ticket: TicketSummary) => {
    const prefix = ticketPrefix(ticket.number);
    const tone = prefixTone(prefix);
    const width = waitWidth(ticket.waitMinutes, maxWait);
    const selected = selectedTicketId === ticket.id;
    return (
      <li key={ticket.id}>
        <button
          type="button"
          className={selected ? 'queue-ticket queue-ticket--selected' : 'queue-ticket'}
          aria-label={`Ticket ${ticket.number} ${ticket.petName}`}
          aria-describedby={`queue-meta-${ticket.id}`}
          onClick={() => onSelectTicket(ticket.id)}
        >
          <span className={`queue-ticket__tab queue-ticket__tab--${tone}`} aria-hidden="true">
            {prefix}
          </span>
          <span className="queue-ticket__body">
            <span className="queue-ticket__title">
              <span className="queue-ticket__code">{ticket.number}</span>
              <span className="queue-ticket__pet">{ticket.petName}</span>
            </span>
            <span className="queue-ticket__meta" id={`queue-meta-${ticket.id}`}>
              {ticket.ownerName} · {ticket.visitReason}
              {ticket.type === 'appointment' ? ' · Appointment' : ''}
              {ticket.priority === 'urgent' ? ' · Urgent' : ''}
              {ticket.waitMinutes !== null ? ` · Waited ${ticket.waitMinutes} min` : ''}
              {` · ${ticketStatusLabel(ticket.status)}`}
            </span>
            {width !== null && (
              <span className="queue-ticket__wait" aria-hidden="true">
                <span className="queue-ticket__track">
                  <span
                    className={
                      ticket.priority === 'urgent'
                        ? 'queue-ticket__fill queue-ticket__fill--urgent'
                        : 'queue-ticket__fill'
                    }
                    style={{ width: `${width}%` }}
                  />
                </span>
                <span className="queue-ticket__wait-label">{ticket.waitMinutes} min</span>
              </span>
            )}
            {ticket.roomName && (
              <span className="queue-ticket__room" aria-hidden="true">
                {ticket.roomName}
              </span>
            )}
          </span>
          <span
            className={`queue-ticket__stamp queue-ticket__stamp--${ticket.status}`}
            aria-hidden="true"
          >
            {ticketStatusLabel(ticket.status)}
          </span>
        </button>
      </li>
    );
  };

  const renderCalledTicket = (ticket: RoomActiveTicket, roomName: string) => {
    const prefix = ticketPrefix(ticket.number);
    const tone = prefixTone(prefix);
    const selected = selectedTicketId === ticket.id;
    const waitMinutes = ticket.waitMinutes ?? null;
    const width = waitWidth(waitMinutes, maxWait);
    const meta = [
      ticket.ownerName,
      ticket.visitReason,
      ticket.type === 'appointment' ? 'Appointment' : null,
      ticket.priority === 'urgent' ? 'Urgent' : null,
      waitMinutes !== null ? `Waited ${waitMinutes} min` : null,
      ticketStatusLabel(ticket.status),
    ]
      .filter(Boolean)
      .join(' · ');
    return (
      <li key={ticket.id}>
        <button
          type="button"
          className={selected ? 'queue-ticket queue-ticket--selected' : 'queue-ticket'}
          aria-label={`Ticket ${ticket.number} ${ticket.petName}`}
          aria-describedby={`queue-meta-${ticket.id}`}
          onClick={() => onSelectTicket(ticket.id)}
        >
          <span className={`queue-ticket__tab queue-ticket__tab--${tone}`} aria-hidden="true">
            {prefix}
          </span>
          <span className="queue-ticket__body">
            <span className="queue-ticket__title">
              <span className="queue-ticket__code">{ticket.number}</span>
              <span className="queue-ticket__pet">{ticket.petName}</span>
            </span>
            <span className="queue-ticket__meta" id={`queue-meta-${ticket.id}`}>
              {meta}
            </span>
            {width !== null && (
              <span className="queue-ticket__wait" aria-hidden="true">
                <span className="queue-ticket__track">
                  <span
                    className={
                      ticket.priority === 'urgent'
                        ? 'queue-ticket__fill queue-ticket__fill--urgent'
                        : 'queue-ticket__fill'
                    }
                    style={{ width: `${width}%` }}
                  />
                </span>
                <span className="queue-ticket__wait-label">{waitMinutes} min</span>
              </span>
            )}
            <span className="queue-ticket__room" aria-hidden="true">
              {roomName}
            </span>
          </span>
          <span
            className={`queue-ticket__stamp queue-ticket__stamp--${ticket.status}`}
            aria-hidden="true"
          >
            {ticketStatusLabel(ticket.status)}
          </span>
        </button>
      </li>
    );
  };

  return (
    <section className="card queue-board" aria-label="Queue">
      <div className="queue-controls">
        <label htmlFor="queue-room">Room</label>
        <select
          id="queue-room"
          className="kiosk-input"
          value={effectiveRoomId ?? ''}
          disabled={activeRooms.length === 0}
          onChange={(event) => setRoomId(Number(event.target.value))}
        >
          {activeRooms.map((room) => (
            <option key={room.id} value={room.id}>
              {room.name}
            </option>
          ))}
        </select>
        <TouchButton
          onClick={() => void runCallNext(false)}
          loading={busyAll}
          disabled={readOnly || snapshot.waiting.length === 0 || effectiveRoomId === null}
          disabledReason={
            readOnly
              ? 'Reconnecting to the server. Actions return when the connection is back.'
              : snapshot.waiting.length === 0
                ? 'No one is waiting to be called.'
                : effectiveRoomId === null
                  ? 'Add an active room before calling the next visitor.'
                  : undefined
          }
        >
          Call next
        </TouchButton>
        {canAddWalkIn && onOpenAddWalkIn && (
          <TouchButton
            className="touch-button--secondary"
            disabled={readOnly}
            disabledReason={readOnly ? 'Reconnecting to the server. Actions return when the connection is back.' : undefined}
            onClick={onOpenAddWalkIn}
          >
            Add walk-in
          </TouchButton>
        )}
        {!readOnly && (snapshot.waiting.length === 0 || effectiveRoomId === null) && (
          <p className="form-hint queue-controls__hint">
            {snapshot.waiting.length === 0
              ? 'No one is waiting to be called.'
              : 'Add an active room to call the next visitor.'}
          </p>
        )}
      </div>

      <h2>Waiting ({snapshot.waiting.length})</h2>
      {snapshot.waiting.length === 0 ? (
        <p>No one is waiting.</p>
      ) : (
        <ul aria-label="Waiting tickets" className="queue-list">
          {snapshot.waiting.map(renderTicketButton)}
        </ul>
      )}

      {snapshot.onHold.length > 0 && (
        <>
          <h2>On hold ({snapshot.onHold.length})</h2>
          <ul aria-label="On hold tickets" className="queue-list">
            {snapshot.onHold.map(renderTicketButton)}
          </ul>
        </>
      )}

      {calledTickets.length > 0 && (
        <>
          <h2>Called ({calledTickets.length})</h2>
          <ul aria-label="Called tickets" className="queue-list">
            {calledTickets.map(({ ticket, roomName }) => renderCalledTicket(ticket, roomName))}
          </ul>
        </>
      )}

      {snapshot.inService.length > 0 && (
        <>
          <h2>In service ({snapshot.inService.length})</h2>
          <ul aria-label="In service tickets" className="queue-list">
            {snapshot.inService.map(renderTicketButton)}
          </ul>
        </>
      )}

      {error && (
        <p role="alert" className="staff-error">
          {error}
        </p>
      )}

      {occupied && (
        <OccupiedRoomDialog
          roomName={occupied.room.name}
          activeTickets={occupied.activeTickets}
          onConfirm={() => void runCallNext(true)}
          onCancel={() => setOccupied(null)}
          busy={busy}
          readOnly={readOnly}
        />
      )}

      <section aria-label="Rooms" className="queue-rooms">
        <h2>Rooms</h2>
        <ul>
          {snapshot.rooms.map((room) => (
            <li key={room.id}>
              {room.name}:{' '}
              {room.activeTickets.length === 0
                ? 'empty'
                : room.activeTickets
                    .map((ticket) => `Ticket ${ticket.number} · ${ticket.petName} (${ticketStatusLabel(ticket.status)})`)
                    .join(', ')}
            </li>
          ))}
        </ul>
      </section>
    </section>
  );
}
