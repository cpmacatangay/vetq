import { useCallback, useState } from 'react';
import { ApiError, apiFetch } from '../api.ts';
import { formatWaitRange } from '../shared/format.ts';
import { ticketStatusLabel } from '../shared/labels.ts';
import { TouchButton } from '../shared/TouchButton.tsx';
import { useLiveRevision } from '../shared/useLiveRevision.ts';
import { KioskIcon } from './KioskIcon.tsx';
import type { KioskStatusTicket } from './types.ts';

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

export interface CheckTicketProps {
  onHome: () => void;
  readOnly?: boolean;
}

const LETTER_ROWS = ['ABCDEFGHIJKLM', 'NOPQRSTUVWXYZ'];
const DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];

export function CheckTicket({ onHome, readOnly = false }: CheckTicketProps) {
  const [chars, setChars] = useState('');
  const [result, setResult] = useState<KioskStatusTicket | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const lookup = useCallback(async (value: string) => {
    if (!value || readOnly || loading) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ ticket: KioskStatusTicket }>(
        `/api/kiosk/tickets/${encodeURIComponent(value)}`,
      );
      setResult(res.ticket);
    } catch (err) {
      setResult(null);
      setError(
        err instanceof ApiError && err.code === 'TICKET_NOT_FOUND'
          ? 'Ticket not found for today.'
          : 'Could not check the ticket. Please ask staff.',
      );
    } finally {
      setLoading(false);
    }
  }, [loading, readOnly]);

  useLiveRevision(() => {
    if (result && chars) void lookup(chars);
  });

  const appendChar = (ch: string) => {
    setChars((value) => (value.length >= 10 ? value : value + ch));
  };

  return (
    <main className="screen screen--center kiosk-flow kiosk-check">
      <h1>Check my ticket</h1>
      <p data-testid="keypad-display" className="kiosk-keypad-display" aria-live="polite">
        {chars || '\u00a0'}
      </p>
      <div className="osk ticket-keypad" role="group" aria-label="Ticket keypad">
        {LETTER_ROWS.map((row) => (
          <div className="osk-row" key={row}>
            {[...row].map((ch) => (
              <button
                key={ch}
                type="button"
                className="touch-button osk-key"
                aria-label={`letter ${ch}`}
                onClick={() => appendChar(ch)}
              >
                {ch}
              </button>
            ))}
          </div>
        ))}
        <div className="osk-row">
          {DIGITS.map((digit) => (
            <button
              key={digit}
              type="button"
              className="touch-button osk-key"
              aria-label={`digit ${digit}`}
              onClick={() => appendChar(digit)}
            >
              {digit}
            </button>
          ))}
          <button
            type="button"
            className="touch-button osk-key touch-button--secondary"
            aria-label="Backspace"
            onClick={() => setChars((value) => value.slice(0, -1))}
          >
            <KioskIcon name="backspace" />
          </button>
        </div>
      </div>
      {!chars && !readOnly && (
        <p className="form-hint">Enter your ticket code to check it.</p>
      )}
      <div className="kiosk-actions">
        <TouchButton
          onClick={() => void lookup(chars)}
          loading={loading}
          disabled={readOnly || !chars}
          disabledReason={
            readOnly
              ? 'Reconnecting to the server. Please ask staff for help.'
              : 'Enter your ticket code to check it.'
          }
        >
          <KioskIcon name="search" />
          <span>Check</span>
        </TouchButton>
        <TouchButton className="touch-button--secondary" onClick={onHome}>
          <KioskIcon name="arrow" />
          <span>Back</span>
        </TouchButton>
      </div>
      {error && (
        <p role="alert" className="kiosk-error">
          {error}
        </p>
      )}
      {result && (
        <section className="card kiosk-result" aria-label="Ticket status" aria-live="polite" aria-atomic="true">
          <span
            className={`kiosk-tab kiosk-tab--${prefixTone(
              /^[A-Za-z]+/.exec(result.number)?.[0]?.charAt(0).toUpperCase() ?? '#',
            )}`}
            aria-hidden="true"
          >
            {/^[A-Za-z]+/.exec(result.number)?.[0]?.charAt(0).toUpperCase() ?? '#'}
          </span>
          <span
            className={`kiosk-stamp kiosk-stamp--${result.status}`}
            data-label={`Status: ${ticketStatusLabel(result.status)}`}
            aria-hidden="true"
          />
          <h3>Ticket {result.number}</h3>
          {result.status === 'waiting' && (
            <>
              <p>
                <KioskIcon name="clock" /> Waiting
              </p>
              {result.position !== null && (
                <p>
                  <KioskIcon name="megaphone" />{' '}
                  <span>
                    {result.position <= 1 ? 'You are next' : `Position ${result.position}`}
                  </span>
                </p>
              )}
              {result.estimatedWait && (
                <p>Estimated wait: {formatWaitRange(result.estimatedWait)}</p>
              )}
            </>
          )}
          {result.status === 'called' && (
            <p>
              <KioskIcon name="megaphone" /> Called, please go to{' '}
              {result.roomName ?? 'the front desk'}
            </p>
          )}
          {result.status === 'in_service' && (
            <p>
              <KioskIcon name="clipboard" /> In service
              {result.roomName ? ` in ${result.roomName}` : ''}
            </p>
          )}
          {result.status === 'on_hold' && (
            <p>
              <KioskIcon name="clock" /> On hold
            </p>
          )}
          {result.status === 'completed' && (
            <p>
              <KioskIcon name="check" /> Completed
            </p>
          )}
          {result.status === 'skipped' && (
            <p>
              <KioskIcon name="alert" /> Skipped. Please ask staff.
            </p>
          )}
          {result.status === 'no_show' && (
            <p>
              <KioskIcon name="alert" /> No-show. Please ask staff.
            </p>
          )}
          {result.status === 'cancelled' && (
            <p>
              <KioskIcon name="close" /> Cancelled
            </p>
          )}
        </section>
      )}
    </main>
  );
}
