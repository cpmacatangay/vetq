import { useState, type FormEvent } from 'react';
import { ApiError, apiFetch } from '../api.ts';
import { TouchButton } from '../shared/TouchButton.tsx';
import { KioskIcon } from './KioskIcon.tsx';
import { OnScreenKeyboard } from './OnScreenKeyboard.tsx';
import type { IssuedTicket } from './types.ts';

export interface AppointmentCheckInProps {
  onIssued: (ticket: IssuedTicket) => void;
  onWalkIn: () => void;
  onCancel: () => void;
  readOnly?: boolean;
}

export function AppointmentCheckIn({
  onIssued,
  onWalkIn,
  onCancel,
  readOnly = false,
}: AppointmentCheckInProps) {
  const [code, setCode] = useState('');
  const [phone, setPhone] = useState('');
  const [activeField, setActiveField] = useState<'code' | 'phone'>('code');
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [busy, setBusy] = useState(false);

  const handleKey = (key: string) => {
    if (key === 'next') {
      setActiveField((field) => (field === 'code' ? 'phone' : 'code'));
      return;
    }
    const setter = activeField === 'code' ? setCode : setPhone;
    if (key === 'backspace') {
      setter((value) => value.slice(0, -1));
      return;
    }
    if (activeField === 'phone') {
      if (/^\d$/.test(key)) setter((value) => value + key);
      return;
    }
    if (/^[a-z0-9]$/.test(key)) setter((value) => value + key);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmedCode = code.trim();
    const trimmedPhone = phone.trim();
    if (readOnly || busy || (!trimmedCode && !trimmedPhone)) return;
    setBusy(true);
    setError(null);
    setNotFound(false);
    try {
      const res = await apiFetch<{ ticket: IssuedTicket }>('/api/kiosk/appointments/check-in', {
        method: 'POST',
        body: JSON.stringify(trimmedCode ? { code: trimmedCode } : { phone: trimmedPhone }),
      });
      onIssued(res.ticket);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'APPOINTMENT_NOT_FOUND') {
        setNotFound(true);
        setError('No matching appointment found. Ask staff or take a walk-in ticket.');
      } else {
        setError(err instanceof Error ? err.message : 'Could not check in. Please ask staff.');
      }
      setBusy(false);
    }
  };

  return (
    <main className="screen kiosk-flow">
      <h1>Check in for your appointment</h1>
      <form className="kiosk-appointment-form" onSubmit={submit}>
        <div className={activeField === 'code' ? 'kiosk-field kiosk-field--active' : 'kiosk-field'}>
          <label htmlFor="appointment-code">Appointment code</label>
          <input
            id="appointment-code"
            className="kiosk-input"
            value={code}
            autoComplete="off"
            onChange={(event) => setCode(event.target.value)}
            onFocus={() => setActiveField('code')}
          />
        </div>
        <p className="kiosk-or">or</p>
        <div className={activeField === 'phone' ? 'kiosk-field kiosk-field--active' : 'kiosk-field'}>
          <label htmlFor="appointment-phone">Phone number</label>
          <input
            id="appointment-phone"
            className="kiosk-input"
            value={phone}
            autoComplete="off"
            inputMode="tel"
            onChange={(event) => setPhone(event.target.value)}
            onFocus={() => setActiveField('phone')}
          />
        </div>
        <OnScreenKeyboard onKey={handleKey} showDigits />
        {error && (
          <p role="alert" className="kiosk-error">
            {error}
          </p>
        )}
        {!readOnly && !code.trim() && !phone.trim() && (
          <p className="form-hint">Enter your appointment code or phone number to check in.</p>
        )}
        {notFound && (
          <TouchButton className="touch-button--secondary" onClick={onWalkIn}>
            <KioskIcon name="ticket" />
            <span>Take a walk-in ticket</span>
          </TouchButton>
        )}
        <div className="kiosk-actions">
          <TouchButton
            type="submit"
            loading={busy}
            disabled={readOnly || (!code.trim() && !phone.trim())}
            disabledReason={
              readOnly
                ? 'Reconnecting to the server. Please ask staff for help.'
                : 'Enter your appointment code or phone number to check in.'
            }
          >
            <KioskIcon name="check" />
            <span>Check in</span>
          </TouchButton>
          <TouchButton className="touch-button--ghost" onClick={onCancel}>
            <KioskIcon name="close" />
            <span>Cancel</span>
          </TouchButton>
        </div>
      </form>
    </main>
  );
}
