import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../api.ts';
import { formatDateTime } from '../shared/format.ts';
import { ticketEventLabel, ticketStatusLabel } from '../shared/labels.ts';
import { TouchButton } from '../shared/TouchButton.tsx';
import { TransferDialog } from './TransferDialog.tsx';
import type {
  RoomWithActive,
  StaffRole,
  StaffUser,
  TicketDetailResponse,
  TicketStatus,
} from './types.ts';

export interface TicketDetailProps {
  ticketId: number;
  user: StaffUser;
  refreshKey: number;
  onChanged: () => void;
  rooms?: RoomWithActive[];
  readOnly?: boolean;
  timeZone?: string;
}

const ACTION_LABELS: Record<string, string> = {
  recall: 'Recall',
  start: 'Visitor arrived: start service',
  complete: 'Complete',
  skip: 'Skip',
  no_show: 'No-show',
  hold: 'Hold',
  return: 'Return to queue',
  cancel: 'Cancel',
};

const ACTION_PATHS: Record<string, string> = {
  recall: 'recall',
  start: 'start',
  complete: 'complete',
  skip: 'skip',
  no_show: 'no-show',
  hold: 'hold',
  return: 'return',
  cancel: 'cancel',
};

const ACTION_ROLES: Record<string, StaffRole[]> = {
  recall: ['receptionist', 'clinical', 'admin'],
  start: ['receptionist', 'clinical', 'admin'],
  complete: ['clinical', 'admin'],
  skip: ['receptionist', 'clinical', 'admin'],
  no_show: ['receptionist', 'clinical', 'admin'],
  hold: ['receptionist', 'clinical', 'admin'],
  return: ['receptionist', 'clinical', 'admin'],
  cancel: ['receptionist', 'admin'],
};

const ACTIONS_BY_STATUS: Record<TicketStatus, string[]> = {
  waiting: ['cancel'],
  called: ['recall', 'start', 'skip', 'no_show', 'hold', 'cancel'],
  in_service: ['complete'],
  skipped: ['return'],
  no_show: ['return'],
  on_hold: ['return', 'cancel'],
  completed: [],
  cancelled: [],
};

export function TicketDetail({
  ticketId,
  user,
  refreshKey,
  onChanged,
  rooms,
  readOnly = false,
  timeZone,
}: TicketDetailProps) {
  const [detail, setDetail] = useState<TicketDetailResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const busy = busyAction !== null;
  const [urgentReason, setUrgentReason] = useState('');
  const [transferOpen, setTransferOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await apiFetch<TicketDetailResponse>(`/api/tickets/${ticketId}`);
        if (!cancelled) {
          setDetail(res);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Could not load the ticket');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [ticketId, refreshKey]);

  const runAction = useCallback(
    async (action: string) => {
      if (busyAction !== null || readOnly) return;
      setBusyAction(action);
      setError(null);
      try {
        await apiFetch(`/api/tickets/${ticketId}/${ACTION_PATHS[action]}`, {
          method: 'POST',
          body: JSON.stringify({}),
        });
        onChanged();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Action failed');
      } finally {
        setBusyAction(null);
      }
    },
    [busyAction, ticketId, onChanged, readOnly],
  );

  const runPriority = useCallback(
    async (payload: { priority: 'urgent' | 'standard'; reason?: string }) => {
      if (busyAction !== null || readOnly) return;
      const key = payload.priority === 'urgent' ? 'urgent' : 'standard';
      setBusyAction(key);
      setError(null);
      try {
        await apiFetch(`/api/tickets/${ticketId}/priority`, {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setUrgentReason('');
        onChanged();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Action failed');
      } finally {
        setBusyAction(null);
      }
    },
    [busyAction, ticketId, onChanged, readOnly],
  );

  if (!detail) {
    return (
      <section className="card staff-detail" aria-label="Ticket details">
        {error ? (
          <p role="alert" className="staff-error">
            {error}
          </p>
        ) : (
          <p>Loading…</p>
        )}
      </section>
    );
  }

  const { ticket, events } = detail;
  const actions = (ACTIONS_BY_STATUS[ticket.status] ?? []).filter((action) =>
    ACTION_ROLES[action]?.includes(user.role),
  );
  const canTransfer =
    (ticket.status === 'called' &&
      (user.role === 'receptionist' || user.role === 'clinical' || user.role === 'admin')) ||
    (ticket.status === 'in_service' && (user.role === 'clinical' || user.role === 'admin'));

  const prefix = /^[A-Za-z]+/.exec(ticket.number)?.[0]?.charAt(0).toUpperCase() ?? '#';
  const waitPct =
    ticket.waitMinutes !== null
      ? Math.max(8, Math.min(100, Math.round((ticket.waitMinutes / 30) * 100)))
      : null;

  return (
    <section className="card staff-detail" aria-label="Ticket details">
      <span className="record-tab" aria-hidden="true">
        {prefix}
      </span>
      <div className="staff-detail__head">
        <div>
          <h2>Ticket {ticket.number}</h2>
          <p className="staff-detail__who">
            {ticket.petName} · {ticket.ownerName}
          </p>
        </div>
        <span
          className={`staff-detail__stamp queue-ticket__stamp queue-ticket__stamp--${ticket.status}`}
          aria-hidden="true"
        >
          {ticketStatusLabel(ticket.status)}
        </span>
      </div>
      <p className="staff-detail__reason">{ticket.visitReason}</p>
      <div className="staff-detail__fields">
        <p>
          {ticket.type === 'appointment'
            ? `Appointment: Yes${ticket.appointmentCode ? ` (${ticket.appointmentCode})` : ''}`
            : 'Appointment: No'}
        </p>
        <p>Status: {ticketStatusLabel(ticket.status)}</p>
        <p className="staff-detail__wait">
          Wait: {ticket.waitMinutes !== null ? `${ticket.waitMinutes} min` : 'not recorded'}
          {waitPct !== null && (
            <span className="staff-detail__track" aria-hidden="true">
              <span className="staff-detail__fill" style={{ width: `${waitPct}%` }} />
            </span>
          )}
        </p>
        {ticket.roomName && <p>Room: {ticket.roomName}</p>}
        {ticket.priority === 'urgent' && <p>Urgent: {ticket.urgentReason}</p>}
        {ticket.recallCount > 0 && <p>Recalls: {ticket.recallCount}</p>}
      </div>
      {error && (
        <p role="alert" className="staff-error">
          {error}
        </p>
      )}
      {(actions.length > 0 || canTransfer) && (
        <div className="staff-actions staff-detail__actions">
          {actions.map((action) => (
            <TouchButton
              key={action}
              className={
                action === 'start' || action === 'complete'
                  ? 'touch-button--secondary staff-detail__main-action'
                  : action === 'cancel'
                    ? 'touch-button--ghost'
                    : 'touch-button--secondary'
              }
              loading={busyAction === action}
              onClick={() => void runAction(action)}
              disabled={readOnly}
              disabledReason={readOnly ? 'Reconnecting to the server. Actions return when the connection is back.' : undefined}
            >
              {ACTION_LABELS[action]}
            </TouchButton>
          ))}
          {canTransfer && (
            <TouchButton
              className="touch-button--secondary"
              onClick={() => setTransferOpen(true)}
              disabled={readOnly || busy}
              disabledReason={
                readOnly
                  ? 'Reconnecting to the server. Actions return when the connection is back.'
                  : busy
                    ? 'Please wait for the current action to finish.'
                    : undefined
              }
            >
              Transfer
            </TouchButton>
          )}
        </div>
      )}
      {ticket.status === 'waiting' && (
        <div className="staff-priority staff-actions">
          {ticket.priority === 'urgent' ? (
            <TouchButton
              className="touch-button--secondary"
              loading={busyAction === 'standard'}
              onClick={() => void runPriority({ priority: 'standard' })}
              disabled={readOnly}
              disabledReason={readOnly ? 'Reconnecting to the server. Actions return when the connection is back.' : undefined}
            >
              Return to standard
            </TouchButton>
          ) : (
            <>
              <label htmlFor="urgent-reason">Urgent reason</label>
              <input
                id="urgent-reason"
                className="kiosk-input"
                value={urgentReason}
                onChange={(event) => setUrgentReason(event.target.value)}
                disabled={readOnly || busy}
              />
              {!urgentReason.trim() && !readOnly && (
                <p className="form-hint">Describe why this visit is urgent to mark it.</p>
              )}
              <TouchButton
                className="touch-button--secondary"
                loading={busyAction === 'urgent'}
                onClick={() =>
                  void runPriority({ priority: 'urgent', reason: urgentReason.trim() })
                }
                disabled={readOnly || !urgentReason.trim() || (busy && busyAction !== 'urgent')}
                disabledReason={
                  readOnly
                    ? 'Reconnecting to the server. Actions return when the connection is back.'
                    : !urgentReason.trim()
                      ? 'Enter a reason to mark this visit urgent.'
                      : busy
                        ? 'Please wait for the current action to finish.'
                        : undefined
                }
              >
                Mark urgent
              </TouchButton>
            </>
          )}
        </div>
      )}
      <h3>History</h3>
      <ol aria-label="Ticket history" className="staff-events">
        {events.map((event) => (
          <li key={event.id}>
            <time dateTime={event.createdAt}>{formatDateTime(event.createdAt, timeZone)}</time>{' '}
            <span>
              {ticketEventLabel(event.action)} → {ticketStatusLabel(event.toStatus)}
              {event.roomName ? ` · ${event.roomName}` : ''}
              {event.actorName ? ` · by ${event.actorName}` : ''}
              {event.note ? ` · ${event.note}` : ''}
            </span>
          </li>
        ))}
      </ol>
      {transferOpen && (
        <TransferDialog
          ticketId={ticketId}
          ticketNumber={ticket.number}
          currentRoomId={ticket.roomId}
          rooms={rooms ?? []}
          readOnly={readOnly}
          onTransferred={() => {
            setTransferOpen(false);
            onChanged();
          }}
          onClose={() => setTransferOpen(false)}
        />
      )}
    </section>
  );
}
