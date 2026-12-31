import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../api.ts';
import { formatDateTime } from '../shared/format.ts';
import { AUDIT_ACTION_OPTIONS, auditActionLabel } from '../shared/labels.ts';
import { RetryNotice } from '../shared/RetryNotice.tsx';
import { TouchButton } from '../shared/TouchButton.tsx';
import { DeleteHistory } from './DeleteHistory.tsx';

interface AuditEntryView {
  id: number;
  actorName: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  details: unknown;
  createdAt: string;
}

const PAGE_SIZE = 50;

export function AuditPage({ timeZone }: { timeZone?: string }) {
  const [entries, setEntries] = useState<AuditEntryView[] | null>(null);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [action, setAction] = useState('');
  const [actorId, setActorId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [applied, setApplied] = useState({ action: '', actorId: '', from: '', to: '' });
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const load = useCallback(async () => {
    const params = new URLSearchParams();
    if (applied.action.trim()) params.set('action', applied.action.trim());
    if (applied.actorId.trim()) params.set('actorId', applied.actorId.trim());
    if (applied.from) params.set('from', applied.from);
    if (applied.to) params.set('to', applied.to);
    params.set('limit', String(PAGE_SIZE));
    params.set('offset', String(offset));
    setLoadError(null);
    try {
      const res = await apiFetch<{ entries: AuditEntryView[]; total: number }>(
        `/api/admin/audit-log?${params.toString()}`,
      );
      setEntries(res.entries);
      setTotal(res.total);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Could not load the audit log');
    }
  }, [applied, offset]);

  useEffect(() => {
    void load();
  }, [load, reloadKey]);

  const applyFilters = () => {
    setOffset(0);
    setApplied({ action, actorId, from, to });
  };

  return (
    <div className="admin-audit">
      <section className="card admin-page" aria-label="Audit log">
        <h2>Audit log</h2>
        <div className="staff-form">
          <label htmlFor="audit-action">Action</label>
          <select
            id="audit-action"
            className="kiosk-input"
            value={action}
            onChange={(event) => setAction(event.target.value)}
          >
            <option value="">All actions</option>
            {AUDIT_ACTION_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <label htmlFor="audit-actor">Actor ID</label>
          <input
            id="audit-actor"
            className="kiosk-input"
            inputMode="numeric"
            value={actorId}
            onChange={(event) => setActorId(event.target.value)}
          />
          <label htmlFor="audit-from">From</label>
          <input
            id="audit-from"
            className="kiosk-input"
            type="date"
            value={from}
            onChange={(event) => setFrom(event.target.value)}
          />
          <label htmlFor="audit-to">To</label>
          <input
            id="audit-to"
            className="kiosk-input"
            type="date"
            value={to}
            onChange={(event) => setTo(event.target.value)}
          />
          <TouchButton onClick={applyFilters}>Apply filters</TouchButton>
        </div>
        {entries === null ? (
          loadError ? (
            <RetryNotice message={loadError} onRetry={() => void load()} />
          ) : (
            <p>Loading…</p>
          )
        ) : (
          <>
            {loadError && <RetryNotice message={loadError} onRetry={() => void load()} />}
            {entries.length === 0 ? (
              <p>No audit entries found.</p>
            ) : (
              <ul className="admin-list" aria-label="Audit entries">
                {entries.map((entry) => (
                  <li key={entry.id}>
                    {auditActionLabel(entry.action)} · {entry.entityType.replace(/_/g, ' ')}{' '}
                    {entry.entityId ?? ''} · by {entry.actorName ?? 'system'} ·{' '}
                    <time dateTime={entry.createdAt}>{formatDateTime(entry.createdAt, timeZone)}</time>
                    {entry.details !== null && entry.details !== undefined && (
                      <details className="audit-details">
                        <summary>Details</summary>
                        <pre>{JSON.stringify(entry.details, null, 2)}</pre>
                      </details>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
        <p>
          Showing {entries?.length ?? 0} of {total}
        </p>
        <div className="staff-actions">
          <TouchButton
            className="touch-button--secondary"
            disabled={offset <= 0}
            disabledReason={offset <= 0 ? 'You are already on the first page.' : undefined}
            onClick={() => setOffset((current) => Math.max(0, current - PAGE_SIZE))}
          >
            Previous page
          </TouchButton>
          <TouchButton
            className="touch-button--secondary"
            disabled={offset + PAGE_SIZE >= total}
            disabledReason={
              offset + PAGE_SIZE >= total ? 'There are no more entries to show.' : undefined
            }
            onClick={() => setOffset((current) => current + PAGE_SIZE)}
          >
            Next page
          </TouchButton>
        </div>
        {(offset <= 0 || offset + PAGE_SIZE >= total) && (
          <p className="form-hint">
            {offset <= 0 && offset + PAGE_SIZE >= total
              ? 'Showing all entries.'
              : offset <= 0
                ? 'Start of the list.'
                : 'End of the list.'}
          </p>
        )}
      </section>
      <DeleteHistory onDeleted={() => setReloadKey((key) => key + 1)} />
    </div>
  );
}
