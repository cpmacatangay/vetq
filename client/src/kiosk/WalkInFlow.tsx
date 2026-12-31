import { useRef, useState } from 'react';
import { apiFetch } from '../api.ts';
import { TouchButton } from '../shared/TouchButton.tsx';
import { OnScreenKeyboard } from './OnScreenKeyboard.tsx';
import { KioskIcon } from './KioskIcon.tsx';
import { newRequestId } from './requestId.ts';
import type { IssuedTicket, VisitReason } from './types.ts';

export interface WalkInFlowProps {
  reasons: VisitReason[];
  onIssued: (ticket: IssuedTicket) => void;
  onCancel: () => void;
  readOnly?: boolean;
}

export function WalkInFlow({ reasons, onIssued, onCancel, readOnly = false }: WalkInFlowProps) {
  const [step, setStep] = useState<'reason' | 'names'>('reason');
  const [reasonId, setReasonId] = useState<number | null>(null);
  const [petName, setPetName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [activeField, setActiveField] = useState<'pet' | 'owner'>('pet');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const requestIdRef = useRef<string | null>(null);

  const chooseReason = (id: number) => {
    if (readOnly) return;
    setReasonId(id);
    requestIdRef.current ??= newRequestId();
    setError(null);
    setStep('names');
  };

  const handleKey = (key: string) => {
    if (key === 'next') {
      setActiveField((field) => (field === 'pet' ? 'owner' : 'pet'));
      return;
    }
    const setter = activeField === 'pet' ? setPetName : setOwnerName;
    if (key === 'backspace') {
      setter((value) => value.slice(0, -1));
      return;
    }
    setter((value) => value + key);
  };

  const submit = async () => {
    if (readOnly || submittingRef.current || reasonId === null) return;
    const pet = petName.trim();
    const owner = ownerName.trim();
    if (!pet || !owner) return;
    submittingRef.current = true;
    setSubmitting(true);
    setError(null);
    requestIdRef.current ??= newRequestId();
    try {
      const res = await apiFetch<{ ticket: IssuedTicket }>('/api/kiosk/tickets', {
        method: 'POST',
        body: JSON.stringify({
          requestId: requestIdRef.current,
          visitReasonId: reasonId,
          petName: pet,
          ownerName: owner,
        }),
      });
      onIssued(res.ticket);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please ask staff.');
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  if (step === 'reason') {
    return (
      <main className="screen screen--center kiosk-flow">
        <h1>What brings you in?</h1>
        <div className="kiosk-reasons">
          {reasons.map((reason) => (
            <TouchButton
              key={reason.id}
              className="kiosk-reason"
              disabled={readOnly}
              disabledReason={readOnly ? 'Reconnecting to the server. Please ask staff for help.' : undefined}
              onClick={() => chooseReason(reason.id)}
            >
              <KioskIcon name="clipboard" />
              <span>{reason.name}</span>
            </TouchButton>
          ))}
        </div>
        <TouchButton className="touch-button--ghost" onClick={onCancel}>
          <KioskIcon name="close" />
          <span>Cancel</span>
        </TouchButton>
      </main>
    );
  }

  return (
    <main className="screen kiosk-flow">
      <h1>Who is visiting?</h1>
      <div className="kiosk-fields">
        <div className={activeField === 'pet' ? 'kiosk-field kiosk-field--active' : 'kiosk-field'}>
          <label htmlFor="pet-name">Pet name</label>
          <input
            id="pet-name"
            className="kiosk-input"
            value={petName}
            required
            autoComplete="off"
            onChange={(e) => setPetName(e.target.value)}
            onFocus={() => setActiveField('pet')}
          />
        </div>
        <div className={activeField === 'owner' ? 'kiosk-field kiosk-field--active' : 'kiosk-field'}>
          <label htmlFor="owner-name">Owner name</label>
          <input
            id="owner-name"
            className="kiosk-input"
            value={ownerName}
            required
            autoComplete="off"
            onChange={(e) => setOwnerName(e.target.value)}
            onFocus={() => setActiveField('owner')}
          />
        </div>
      </div>
      <OnScreenKeyboard onKey={handleKey} />
      {error && <p role="alert" className="kiosk-error">{error}</p>}
      {!readOnly && (!petName.trim() || !ownerName.trim()) && (
        <p className="form-hint">Enter your pet’s name and your own name to get a ticket.</p>
      )}
      <div className="kiosk-actions">
        <TouchButton
          onClick={() => void submit()}
          loading={submitting}
          disabled={readOnly || !petName.trim() || !ownerName.trim()}
          disabledReason={
            readOnly
              ? 'Reconnecting to the server. Please ask staff for help.'
              : !petName.trim()
                ? 'Enter your pet’s name to get a ticket.'
                : !ownerName.trim()
                  ? 'Enter your own name to get a ticket.'
                  : undefined
          }
        >
          <KioskIcon name="check" />
          <span>Get my ticket</span>
        </TouchButton>
        <TouchButton
          className="touch-button--secondary"
          onClick={() => {
            setError(null);
            setStep('reason');
          }}
        >
          <KioskIcon name="arrow" />
          <span>Back</span>
        </TouchButton>
        <TouchButton className="touch-button--ghost" onClick={onCancel}>
          <KioskIcon name="close" />
          <span>Cancel</span>
        </TouchButton>
      </div>
    </main>
  );
}
