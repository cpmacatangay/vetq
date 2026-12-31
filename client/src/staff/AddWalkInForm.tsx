import { useEffect, useRef, useState, type FormEvent } from 'react';
import { apiFetch } from '../api.ts';
import type { VisitReason } from '../kiosk/types.ts';
import { TouchButton } from '../shared/TouchButton.tsx';

export interface AddWalkInFormProps {
  reasons: VisitReason[] | null;
  onCreated: () => void;
  onCancel: () => void;
  readOnly?: boolean;
}

export function AddWalkInForm({
  reasons,
  onCreated,
  onCancel,
  readOnly = false,
}: AddWalkInFormProps) {
  const [reasonId, setReasonId] = useState<number | null>(null);
  const [petName, setPetName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const sectionRef = useRef<HTMLElement>(null);
  const reasonRef = useRef<HTMLSelectElement>(null);

  useEffect(() => {
    sectionRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, []);

  useEffect(() => {
    if (reasons !== null && !readOnly) reasonRef.current?.focus();
  }, [reasons, readOnly]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (readOnly || busy || reasonId === null || !petName.trim() || !ownerName.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await apiFetch('/api/tickets', {
        method: 'POST',
        body: JSON.stringify({
          visitReasonId: reasonId,
          petName: petName.trim(),
          ownerName: ownerName.trim(),
        }),
      });
      onCreated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add the ticket');
      setBusy(false);
    }
  };

  return (
    <section ref={sectionRef} className="card staff-add-walkin" aria-label="Add walk-in">
      <h2>Add walk-in</h2>
      <form className="staff-form" onSubmit={submit}>
        <label htmlFor="walkin-reason">Visit reason</label>
        <select
          ref={reasonRef}
          id="walkin-reason"
          className="kiosk-input"
          value={reasonId ?? ''}
          required
          disabled={readOnly || reasons === null}
          onChange={(event) => setReasonId(Number(event.target.value))}
        >
          <option value="" disabled>
            Select…
          </option>
          {(reasons ?? []).map((reason) => (
            <option key={reason.id} value={reason.id}>
              {reason.name}
            </option>
          ))}
        </select>
        <label htmlFor="walkin-pet">Pet name</label>
        <input
          id="walkin-pet"
          className="kiosk-input"
          value={petName}
          required
          autoComplete="off"
          disabled={readOnly}
          onChange={(event) => setPetName(event.target.value)}
        />
        <label htmlFor="walkin-owner">Owner name</label>
        <input
          id="walkin-owner"
          className="kiosk-input"
          value={ownerName}
          required
          autoComplete="off"
          disabled={readOnly}
          onChange={(event) => setOwnerName(event.target.value)}
        />
        {error && (
          <p role="alert" className="staff-error">
            {error}
          </p>
        )}
        {!readOnly && (reasonId === null || !petName.trim() || !ownerName.trim()) && (
          <p className="form-hint">
            Choose a visit reason and enter the pet and owner names to add a walk-in.
          </p>
        )}
        <div className="staff-actions">
          <TouchButton
            type="submit"
            className="touch-button--secondary"
            loading={busy}
            disabled={readOnly || reasonId === null || !petName.trim() || !ownerName.trim()}
            disabledReason={
              readOnly
                ? 'Reconnecting to the server. Actions return when the connection is back.'
                : reasonId === null
                  ? 'Choose a visit reason.'
                  : !petName.trim()
                    ? "Enter the pet's name."
                    : !ownerName.trim()
                      ? "Enter the owner's name."
                      : undefined
            }
          >
            Add to queue
          </TouchButton>
          <TouchButton
            className="touch-button--ghost"
            onClick={onCancel}
            disabled={busy}
            disabledReason={busy ? 'Please wait for the walk-in to finish saving.' : undefined}
          >
            Cancel
          </TouchButton>
        </div>
      </form>
    </section>
  );
}
