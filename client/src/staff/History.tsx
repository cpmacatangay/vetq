import { useEffect, useState } from 'react';
import { apiFetch } from '../api.ts';
import { formatDateTime } from '../shared/format.ts';
import { ticketStatusLabel } from '../shared/labels.ts';
import { RetryNotice } from '../shared/RetryNotice.tsx';
import type { TicketSummary } from './types.ts';

export interface HistoryProps {
  refreshKey: number;
  timeZone?: string;
  selectedTicketId?: number | null;
  onSelectTicket?: (id: number) => void;
}

export function History({
  refreshKey,
  timeZone,
  selectedTicketId = null,
  onSelectTicket,
}: HistoryProps) {
  const [tickets, setTickets] = useState<TicketSummary[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoadError(null);
      try {
        const res = await apiFetch<{ tickets: TicketSummary[] }>('/api/tickets');
        if (!cancelled) setTickets(res.tickets);
      } catch {
        if (!cancelled) setLoadError('Could not load today’s tickets.');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [refreshKey, retryKey]);

  return (
    <section className="card staff-history" aria-label="Today's tickets">
      <h2>Today's tickets</h2>
      {loadError && (
        <RetryNotice message={loadError} onRetry={() => setRetryKey((key) => key + 1)} />
      )}
      {tickets === null ? (
        loadError ? null : <p>Loading…</p>
      ) : tickets.length === 0 ? (
        <p>No tickets today.</p>
      ) : (
        <ul>
          {tickets.map((ticket) => (
            <li key={ticket.id}>
              {onSelectTicket ? (
                <button
                  type="button"
                  className={
                    selectedTicketId === ticket.id
                      ? 'queue-ticket queue-ticket--selected'
                      : 'queue-ticket'
                  }
                  aria-label={`History ${ticket.number} ${ticket.petName}`}
                  aria-describedby={`history-meta-${ticket.id}`}
                  onClick={() => onSelectTicket(ticket.id)}
                >
                  <span id={`history-meta-${ticket.id}`}>
                    <span>
                      Ticket {ticket.number} · {ticket.petName} · {ticketStatusLabel(ticket.status)}
                    </span>{' '}
                    <time dateTime={ticket.createdAt}>
                      {formatDateTime(ticket.createdAt, timeZone)}
                    </time>
                  </span>
                </button>
              ) : (
                <>
                  <span>
                    Ticket {ticket.number} · {ticket.petName} · {ticketStatusLabel(ticket.status)}
                  </span>{' '}
                  <time dateTime={ticket.createdAt}>
                    {formatDateTime(ticket.createdAt, timeZone)}
                  </time>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
