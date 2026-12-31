import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { apiFetch } from '../api.ts';
import { RetryNotice } from '../shared/RetryNotice.tsx';
import { TouchButton } from '../shared/TouchButton.tsx';
import type { AdminVisitReason } from './types.ts';

export function ReasonsPage() {
  const [reasons, setReasons] = useState<AdminVisitReason[] | null>(null);
  const [name, setName] = useState('');
  const [prefix, setPrefix] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const busy = busyKey !== null;

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const res = await apiFetch<{ visitReasons: AdminVisitReason[] }>(
        '/api/admin/visit-reasons',
      );
      setReasons(res.visitReasons);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Could not load visit reasons');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || !name.trim()) return;
    setBusyKey('add');
    setError(null);
    try {
      await apiFetch('/api/admin/visit-reasons', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          ...(prefix.trim() ? { prefix: prefix.trim() } : {}),
        }),
      });
      setName('');
      setPrefix('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add the reason');
    } finally {
      setBusyKey(null);
    }
  };

  const toggle = async (reason: AdminVisitReason) => {
    if (busy) return;
    setBusyKey(`toggle-${reason.id}`);
    setError(null);
    try {
      await apiFetch(`/api/admin/visit-reasons/${reason.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ active: !reason.active }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update the reason');
    } finally {
      setBusyKey(null);
    }
  };

  const savePrefix = async (reason: AdminVisitReason, value: string) => {
    if (busy) return;
    setBusyKey(`prefix-${reason.id}`);
    setError(null);
    try {
      await apiFetch(`/api/admin/visit-reasons/${reason.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ prefix: value.trim().toUpperCase() }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update the prefix');
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <section className="card admin-page" aria-label="Visit reasons">
      <h2>Visit reasons</h2>
      <form className="staff-form" onSubmit={submit}>
        <label htmlFor="reason-name">New reason</label>
        <input
          id="reason-name"
          className="kiosk-input"
          required
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <label htmlFor="reason-prefix">Ticket prefix (1-3 letters/digits, optional)</label>
        <input
          id="reason-prefix"
          className="kiosk-input"
          value={prefix}
          maxLength={3}
          autoComplete="off"
          placeholder="Auto from name"
          onChange={(event) => setPrefix(event.target.value)}
        />
        {!name.trim() && <p className="form-hint">Enter a name to add a visit reason.</p>}
        <TouchButton
          type="submit"
          loading={busyKey === 'add'}
          disabled={!name.trim()}
          disabledReason={!name.trim() ? 'Enter a name to add a visit reason.' : undefined}
        >
          Add reason
        </TouchButton>
      </form>
      {error && (
        <p role="alert" className="staff-error">
          {error}
        </p>
      )}
      {reasons === null ? (
        loadError ? (
          <RetryNotice message={loadError} onRetry={() => void load()} />
        ) : (
          <p>Loading…</p>
        )
      ) : (
        <>
          {loadError && <RetryNotice message={loadError} onRetry={() => void load()} />}
          <ul className="admin-list">
            {reasons.map((reason) => (
              <li key={reason.id}>
                {reason.name} · {reason.active ? 'active' : 'inactive'} · prefix {reason.prefix}{' '}
                <ReasonPrefix
                  reason={reason}
                  busy={busy && busyKey !== `prefix-${reason.id}`}
                  loading={busyKey === `prefix-${reason.id}`}
                  onSave={(value) => void savePrefix(reason, value)}
                />
                <TouchButton
                  className="touch-button--secondary"
                  loading={busyKey === `toggle-${reason.id}`}
                  disabled={busy && busyKey !== `toggle-${reason.id}`}
                  disabledReason={busy ? 'Please wait for the current change to finish.' : undefined}
                  onClick={() => void toggle(reason)}
                >
                  {reason.active ? 'Deactivate' : 'Activate'}
                </TouchButton>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function ReasonPrefix({
  reason,
  busy,
  loading,
  onSave,
}: {
  reason: AdminVisitReason;
  busy: boolean;
  loading: boolean;
  onSave: (value: string) => void;
}) {
  const [draft, setDraft] = useState(reason.prefix);
  return (
    <>
      <input
        className="kiosk-input admin-inline-input"
        aria-label={`Prefix for ${reason.name}`}
        value={draft}
        maxLength={3}
        onChange={(event) => setDraft(event.target.value.toUpperCase())}
      />
      {!busy &&
        (!/^[A-Z][A-Z0-9]{0,2}$/.test(draft.trim()) || draft.trim() === reason.prefix) && (
          <span className="form-hint">
            {!/^[A-Z][A-Z0-9]{0,2}$/.test(draft.trim())
              ? 'Use 1-3 characters, starting with a letter.'
              : 'Unchanged'}
          </span>
        )}
      <TouchButton
        className="touch-button--secondary"
        loading={loading}
        disabled={
          busy ||
          !/^[A-Z][A-Z0-9]{0,2}$/.test(draft.trim()) ||
          draft.trim() === reason.prefix
        }
        disabledReason={
          busy
            ? 'Please wait for the current change to finish.'
            : !/^[A-Z][A-Z0-9]{0,2}$/.test(draft.trim())
              ? 'Use 1-3 characters starting with a letter.'
              : draft.trim() === reason.prefix
                ? 'The prefix is unchanged.'
                : undefined
        }
        onClick={() => onSave(draft)}
      >
        Save prefix
      </TouchButton>
    </>
  );
}
