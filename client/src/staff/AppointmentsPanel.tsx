import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { apiFetch } from '../api.ts';
import type { AdminAppointment } from '../admin/types.ts';
import { clinicDateTimeToIso, formatDateTime, formatTime } from '../shared/format.ts';
import { appointmentStatusLabel } from '../shared/labels.ts';
import { RetryNotice } from '../shared/RetryNotice.tsx';
import { TouchButton } from '../shared/TouchButton.tsx';

export interface AppointmentsPanelProps {
  canManage: boolean;
  readOnly?: boolean;
  timeZone?: string;
  submitClassName?: string;
}

export function AppointmentsPanel({
  canManage,
  readOnly = false,
  timeZone,
  submitClassName = '',
}: AppointmentsPanelProps) {
  const [appointments, setAppointments] = useState<AdminAppointment[] | null>(null);
  const [reasons, setReasons] = useState<Array<{ id: number; name: string }>>([]);
  const [error, setError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const busy = busyKey !== null;
  const [scheduledAt, setScheduledAt] = useState('');
  const [phone, setPhone] = useState('');
  const [petName, setPetName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [reasonId, setReasonId] = useState('');

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const res = await apiFetch<{ appointments: AdminAppointment[] }>('/api/appointments');
      setAppointments(res.appointments);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Could not load appointments');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!canManage) return;
    let cancelled = false;
    (async () => {
      try {
        const bootstrap = await apiFetch<{ visitReasons: Array<{ id: number; name: string }> }>(
          '/api/kiosk/bootstrap',
        );
        if (!cancelled) setReasons(bootstrap.visitReasons);
      } catch {
        // reasons list is optional; create stays disabled without it
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [canManage]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (
      busy ||
      readOnly ||
      !scheduledAt ||
      !petName.trim() ||
      !ownerName.trim() ||
      !reasonId
    ) {
      return;
    }
    setBusyKey('create');
    setError(null);
    try {
      await apiFetch('/api/appointments', {
        method: 'POST',
        body: JSON.stringify({
          scheduledAt: timeZone
            ? clinicDateTimeToIso(scheduledAt, timeZone)
            : new Date(scheduledAt).toISOString(),
          ...(phone.trim() ? { phone: phone.trim() } : {}),
          petName: petName.trim(),
          ownerName: ownerName.trim(),
          visitReasonId: Number(reasonId),
        }),
      });
      setScheduledAt('');
      setPhone('');
      setPetName('');
      setOwnerName('');
      setReasonId('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create the appointment');
    } finally {
      setBusyKey(null);
    }
  };

  const updateStatus = async (id: number, status: 'no_show' | 'cancelled') => {
    if (busy || readOnly) return;
    setBusyKey(`${status}-${id}`);
    setError(null);
    try {
      await apiFetch(`/api/appointments/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update the appointment');
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <section className="card staff-appointments" aria-label="Appointments">
      <h2>Appointments</h2>
      {canManage && (
        <form className="staff-form" onSubmit={submit}>
          <p className="appointment-meta">
            Appointment codes are generated automatically from the visit reason.
          </p>
          <label htmlFor="appt-scheduled">Scheduled at</label>
          <input
            id="appt-scheduled"
            className="kiosk-input"
            type="datetime-local"
            value={scheduledAt}
            required
            onChange={(event) => setScheduledAt(event.target.value)}
          />
          <label htmlFor="appt-phone">Phone (optional)</label>
          <input
            id="appt-phone"
            className="kiosk-input"
            value={phone}
            autoComplete="off"
            inputMode="tel"
            onChange={(event) => setPhone(event.target.value)}
          />
          <label htmlFor="appt-pet">Pet name</label>
          <input
            id="appt-pet"
            className="kiosk-input"
            value={petName}
            required
            autoComplete="off"
            onChange={(event) => setPetName(event.target.value)}
          />
          <label htmlFor="appt-owner">Owner name</label>
          <input
            id="appt-owner"
            className="kiosk-input"
            value={ownerName}
            required
            autoComplete="off"
            onChange={(event) => setOwnerName(event.target.value)}
          />
          <label htmlFor="appt-reason">Visit reason</label>
          <select
            id="appt-reason"
            className="kiosk-input"
            required
            value={reasonId}
            onChange={(event) => setReasonId(event.target.value)}
          >
            <option value="" disabled>
              Select…
            </option>
            {reasons.map((reason) => (
              <option key={reason.id} value={reason.id}>
                {reason.name}
              </option>
            ))}
          </select>
          {!readOnly &&
            (!scheduledAt || !petName.trim() || !ownerName.trim() || !reasonId) && (
              <p className="form-hint">
                Fill in the scheduled time, pet, owner and visit reason to add an appointment.
              </p>
            )}
          <TouchButton
            type="submit"
            className={submitClassName}
            loading={busyKey === 'create'}
            disabled={
              readOnly ||
              !scheduledAt ||
              !petName.trim() ||
              !ownerName.trim() ||
              !reasonId
            }
            disabledReason={
              readOnly
                ? 'Reconnecting to the server. Actions return when the connection is back.'
                : !scheduledAt
                  ? 'Choose the scheduled date and time.'
                  : !petName.trim()
                    ? "Enter the pet's name."
                    : !ownerName.trim()
                      ? "Enter the owner's name."
                      : !reasonId
                        ? 'Choose a visit reason.'
                        : undefined
            }
          >
            Add appointment
          </TouchButton>
        </form>
      )}
      {error && (
        <p role="alert" className="staff-error">
          {error}
        </p>
      )}
      {appointments === null ? (
        loadError ? (
          <RetryNotice message={loadError} onRetry={() => void load()} />
        ) : (
          <p>Loading…</p>
        )
      ) : appointments.length === 0 ? (
        <>
          {loadError && <RetryNotice message={loadError} onRetry={() => void load()} />}
          <p>No appointments.</p>
        </>
      ) : (
        <>
          {loadError && <RetryNotice message={loadError} onRetry={() => void load()} />}
          <ul className="admin-list">
            {appointments.map((appointment) => (
              <li key={appointment.id}>
                <span>
                  {appointment.code} · {appointment.petName} · {appointmentStatusLabel(appointment.status)}
                </span>{' '}
                <span className="appointment-meta">
                  Scheduled: {formatDateTime(appointment.scheduledAt, timeZone)} · Owner:{' '}
                  {appointment.ownerName} · Reason: {appointment.visitReason}
                  {appointment.phone ? ` · Phone: ${appointment.phone}` : ''}
                </span>{' '}
                {canManage && appointment.status === 'booked' && (
                  <>
                    <TouchButton
                      className="touch-button--secondary"
                      loading={busyKey === `no_show-${appointment.id}`}
                      disabled={
                        readOnly ||
                        (busy && busyKey !== `no_show-${appointment.id}`)
                      }
                      disabledReason={
                        readOnly
                          ? 'Reconnecting to the server. Actions return when the connection is back.'
                          : busy
                            ? 'Please wait for the current change to finish.'
                            : undefined
                      }
                      onClick={() => void updateStatus(appointment.id, 'no_show')}
                    >
                      Mark no-show
                    </TouchButton>{' '}
                    <TouchButton
                      className="touch-button--secondary"
                      loading={busyKey === `cancelled-${appointment.id}`}
                      disabled={
                        readOnly ||
                        (busy && busyKey !== `cancelled-${appointment.id}`)
                      }
                      disabledReason={
                        readOnly
                          ? 'Reconnecting to the server. Actions return when the connection is back.'
                          : busy
                            ? 'Please wait for the current change to finish.'
                            : undefined
                      }
                      onClick={() => void updateStatus(appointment.id, 'cancelled')}
                    >
                      Cancel appointment
                    </TouchButton>
                  </>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function clinicDay(iso: string, timeZone?: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(iso));
}

export function AppointmentsToday({ timeZone }: { timeZone?: string }) {
  const [appointments, setAppointments] = useState<AdminAppointment[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await apiFetch<{ appointments: AdminAppointment[] }>('/api/appointments');
        if (!cancelled) setAppointments(res.appointments);
      } catch {
        // The full appointments panel below carries the retry; the strip stays quiet.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (appointments === null) return null;
  const today = clinicDay(new Date().toISOString(), timeZone);
  const todays = appointments
    .filter((appointment) => clinicDay(appointment.scheduledAt, timeZone) === today)
    .sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));
  const booked = todays.filter((appointment) => appointment.status === 'booked');
  return (
    <div className="appointments-today">
      <h2 className="appointments-today__label">Appointments today</h2>
      {todays.length === 0 ? (
        <p className="appointments-today__empty">No appointments today.</p>
      ) : (
        <ul className="appointments-today__list">
          {todays.slice(0, 3).map((appointment) => (
            <li key={appointment.id}>
              <time dateTime={appointment.scheduledAt}>
                {formatTime(appointment.scheduledAt, timeZone)}
              </time>{' '}
              {appointment.petName} · {appointment.visitReason}
            </li>
          ))}
          {todays.length > 3 && (
            <li className="appointments-today__more">+{todays.length - 3} more</li>
          )}
        </ul>
      )}
      <span className="appointments-today__count">{booked.length} booked</span>
    </div>
  );
}
