import { useCallback, useState } from 'react';
import { apiFetch } from '../api.ts';
import { formatWaitRange } from '../shared/format.ts';
import { ticketStatusLabel } from '../shared/labels.ts';
import { TouchButton } from '../shared/TouchButton.tsx';
import { useLiveRevision } from '../shared/useLiveRevision.ts';
import { KioskIcon } from './KioskIcon.tsx';
import type { IssuedTicket, KioskStatusTicket, TicketStatus, WaitRange } from './types.ts';

const PREFIX_TONES: Record<string, 'blue' | 'ochre' | 'red'> = {
  A: 'ochre',
  C: 'blue',
  D: 'blue',
  E: 'red',
  G: 'ochre',
  S: 'blue',
  V: 'red',
};
const FALLBACK_TONES = ['blue', 'ochre', 'red'] as const;

function prefixTone(prefix: string) {
  if (prefix === '#') return 'red';
  return PREFIX_TONES[prefix] ?? FALLBACK_TONES[(prefix.charCodeAt(0) - 65) % 3]!;
}

export interface TicketIssuedProps {
  ticket: IssuedTicket;
  onDone: () => void;
}

export function TicketIssued({ ticket, onDone }: TicketIssuedProps) {
  const [status, setStatus] = useState<TicketStatus>(ticket.status ?? 'waiting');
  const [position, setPosition] = useState<number | null>(ticket.position ?? null);
  const [estimatedWait, setEstimatedWait] = useState<WaitRange | null>(
    ticket.estimatedWait ?? null,
  );
  const [roomName, setRoomName] = useState<string | null>(ticket.roomName ?? null);

  const refresh = useCallback(async () => {
    try {
      const res = await apiFetch<{ ticket: KioskStatusTicket }>(
        `/api/kiosk/tickets/${encodeURIComponent(ticket.number)}`,
      );
      setStatus(res.ticket.status);
      setPosition(res.ticket.position);
      setEstimatedWait(res.ticket.estimatedWait);
      setRoomName(res.ticket.roomName);
    } catch {
      // Keep showing the last known state; the next live revision retries.
    }
  }, [ticket.number]);

  useLiveRevision(() => {
    void refresh();
  });

  const prefix = /^[A-Za-z]+/.exec(ticket.number)?.[0]?.charAt(0).toUpperCase() ?? '#';
  const tone = prefixTone(prefix);

  return (
    <main className="screen screen--center kiosk-issued">
      <div className="kiosk-issued-card">
        <span className={`kiosk-tab kiosk-tab--${tone}`} aria-hidden="true">
          {prefix}
        </span>
        <span
          className={`kiosk-stamp kiosk-stamp--${status}`}
          data-label={`Status: ${ticketStatusLabel(status)}`}
          aria-hidden="true"
        />
        <h1>Ticket {ticket.number}</h1>
        <p className="kiosk-pet">{ticket.petName}</p>
        <div role="status" aria-live="polite" aria-atomic="true" className="kiosk-issued-status">
          {status === 'waiting' && (
            <>
              <p className="kiosk-position">
                <KioskIcon name="clock" />{' '}
                {position === null ? 'Waiting' : position <= 1 ? 'You are next' : `Position ${position}`}
              </p>
              <p>Estimated wait: {formatWaitRange(estimatedWait ?? { minMinutes: 0, maxMinutes: 0 })}</p>
            </>
          )}
          {status === 'called' && (
            <p className="kiosk-call">
              <KioskIcon name="megaphone" /> Please go to {roomName ?? 'the front desk'}
            </p>
          )}
          {status === 'in_service' && (
            <p>
              <KioskIcon name="clipboard" /> In service{roomName ? ` in ${roomName}` : ''}
            </p>
          )}
          {status === 'on_hold' && (
            <p>
              <KioskIcon name="clock" /> On hold
            </p>
          )}
          {status === 'completed' && (
            <p>
              <KioskIcon name="check" /> Visit completed
            </p>
          )}
          {status === 'skipped' && (
            <p>
              <KioskIcon name="alert" /> Please ask staff for help.
            </p>
          )}
          {status === 'no_show' && (
            <p>
              <KioskIcon name="alert" /> Marked as no-show. Please ask staff.
            </p>
          )}
          {status === 'cancelled' && (
            <p>
              <KioskIcon name="close" /> Cancelled. Please ask staff.
            </p>
          )}
        </div>
        <TouchButton className="kiosk-issued-done" onClick={onDone}>
          <KioskIcon name="check" />
          <span>Done</span>
        </TouchButton>
      </div>
    </main>
  );
}
