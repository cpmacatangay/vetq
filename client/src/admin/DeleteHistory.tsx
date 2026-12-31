import { useState, type FormEvent } from 'react';
import { apiFetch } from '../api.ts';
import { TouchButton } from '../shared/TouchButton.tsx';

export interface DeleteHistoryProps {
  onDeleted?: () => void;
}

export function DeleteHistory({ onDeleted }: DeleteHistoryProps) {
  const [ticketId, setTicketId] = useState('');
  const [confirmTicket, setConfirmTicket] = useState(false);
  const [beforeDate, setBeforeDate] = useState('');
  const [confirmPurge, setConfirmPurge] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<'delete' | 'purge' | null>(null);
  const busy = busyKey !== null;

  const deleteTicket = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || !ticketId.trim() || !confirmTicket) return;
    setBusyKey('delete');
    setError(null);
    setMessage(null);
    try {
      await apiFetch<{ deleted: number }>(
        `/api/admin/tickets/${encodeURIComponent(ticketId.trim())}?confirm=true`,
        { method: 'DELETE' },
      );
      setMessage(`Deleted ticket ${ticketId.trim()}.`);
      setTicketId('');
      setConfirmTicket(false);
      onDeleted?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete the ticket history');
    } finally {
      setBusyKey(null);
    }
  };

  const purge = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || !beforeDate || !confirmPurge) return;
    setBusyKey('purge');
    setError(null);
    setMessage(null);
    try {
      const res = await apiFetch<{ deleted: number }>('/api/admin/tickets/purge', {
        method: 'POST',
        body: JSON.stringify({ beforeDate, confirm: true }),
      });
      setMessage(`Deleted ${res.deleted} tickets.`);
      onDeleted?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not purge ticket history');
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <section className="card admin-page" aria-label="Delete ticket history">
      <h2>Delete ticket history</h2>
      {message && <p role="status">{message}</p>}
      {error && (
        <p role="alert" className="staff-error">
          {error}
        </p>
      )}
      <form className="staff-form" onSubmit={deleteTicket}>
        <h3>Delete one ticket</h3>
        <label htmlFor="delete-ticket-id">Ticket ID to delete</label>
        <input
          id="delete-ticket-id"
          className="kiosk-input"
          value={ticketId}
          required
          inputMode="numeric"
          autoComplete="off"
          aria-describedby="delete-ticket-hint"
          onChange={(event) => setTicketId(event.target.value)}
        />
        <p id="delete-ticket-hint" className="field-hint">
          Use the numeric ticket ID shown in the audit log, for example “ticket 12”.
        </p>
        <label htmlFor="confirm-delete-ticket" className="admin-check">
          <input
            id="confirm-delete-ticket"
            type="checkbox"
            checked={confirmTicket}
            onChange={(event) => setConfirmTicket(event.target.checked)}
          />{' '}
          I confirm deleting this ticket history
        </label>
        {(!ticketId.trim() || !confirmTicket) && (
          <p className="form-hint">
            Enter the ticket ID and tick the confirmation box to enable deletion.
          </p>
        )}
        <TouchButton
          type="submit"
          className="touch-button--danger-outline"
          loading={busyKey === 'delete'}
          disabled={!ticketId.trim() || !confirmTicket || (busy && busyKey !== 'delete')}
          disabledReason={
            !ticketId.trim()
              ? 'Enter the numeric ticket ID to delete.'
              : !confirmTicket
                ? 'Tick the confirmation box to enable deletion.'
                : busy
                  ? 'Please wait for the current change to finish.'
                  : undefined
          }
        >
          Delete ticket
        </TouchButton>
      </form>
      <form className="staff-form" onSubmit={purge}>
        <h3>Purge older tickets</h3>
        <label htmlFor="purge-before">Delete tickets before</label>
        <input
          id="purge-before"
          className="kiosk-input"
          type="date"
          value={beforeDate}
          required
          onChange={(event) => setBeforeDate(event.target.value)}
        />
        <label htmlFor="confirm-purge" className="admin-check">
          <input
            id="confirm-purge"
            type="checkbox"
            checked={confirmPurge}
            onChange={(event) => setConfirmPurge(event.target.checked)}
          />{' '}
          I confirm purging old ticket history
        </label>
        {(!beforeDate || !confirmPurge) && (
          <p className="form-hint">
            Choose a cut-off date and tick the confirmation box to enable purging.
          </p>
        )}
        <TouchButton
          type="submit"
          className="touch-button--danger-outline"
          loading={busyKey === 'purge'}
          disabled={!beforeDate || !confirmPurge || (busy && busyKey !== 'purge')}
          disabledReason={
            !beforeDate
              ? 'Choose the cut-off date for the purge.'
              : !confirmPurge
                ? 'Tick the confirmation box to enable purging.'
                : busy
                  ? 'Please wait for the current change to finish.'
                  : undefined
          }
        >
          Purge history
        </TouchButton>
      </form>
    </section>
  );
}
