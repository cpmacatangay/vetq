import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { apiFetch } from '../api.ts';
import { BrandMark } from '../shared/BrandMark.tsx';
import { SheetBase } from '../shared/SheetBase.tsx';
import { TouchButton } from '../shared/TouchButton.tsx';
import { useOrientation } from '../shared/useOrientation.ts';
import { useLiveRevision } from '../shared/useLiveRevision.ts';
import { AppointmentCheckIn } from './AppointmentCheckIn.tsx';
import { CheckTicket } from './CheckTicket.tsx';
import { KioskIcon } from './KioskIcon.tsx';
import { TicketIssued } from './TicketIssued.tsx';
import { useIdleReset } from './useIdleReset.ts';
import { WalkInFlow } from './WalkInFlow.tsx';
import type { IssuedTicket, KioskBootstrap } from './types.ts';
import './kiosk.css';

type Screen = 'home' | 'walkin' | 'issued' | 'check' | 'appointment';

export function KioskApp() {
  const orientation = useOrientation();
  const [screen, setScreen] = useState<Screen>('home');
  const [bootstrap, setBootstrap] = useState<KioskBootstrap | null>(null);
  const [bootstrapError, setBootstrapError] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [issued, setIssued] = useState<IssuedTicket | null>(null);
  const live = useLiveRevision(() => undefined);
  const readOnly = !live.connected;

  const loadBootstrap = useCallback(async () => {
    try {
      setBootstrap(await apiFetch<KioskBootstrap>('/api/kiosk/bootstrap'));
      setBootstrapError(false);
    } catch {
      setBootstrapError(true);
    }
  }, []);

  useEffect(() => {
    void loadBootstrap();
  }, [loadBootstrap]);

  useIdleReset(screen !== 'home', 60_000, () => {
    setIssued(null);
    setScreen('home');
  });

  const baseLabel: Record<Screen, string> = {
    home: 'Kiosk',
    walkin: 'Take a ticket',
    issued: 'Your ticket',
    check: 'Check my ticket',
    appointment: 'Appointment check-in',
  };

  const wrap = (content: ReactNode) => (
    <div className="kiosk-root" data-orientation={orientation}>
      {readOnly && (
        <p role="status" className="kiosk-reconnect">
          Reconnecting…
        </p>
      )}
      {content}
      <SheetBase label={baseLabel[screen]} note="Ask staff if you need help" />
    </div>
  );

  if (screen === 'walkin') {
    return wrap(
      <WalkInFlow
        reasons={bootstrap?.visitReasons ?? []}
        readOnly={readOnly}
        onIssued={(ticket) => {
          setIssued(ticket);
          setScreen('issued');
        }}
        onCancel={() => setScreen('home')}
      />,
    );
  }
  if (screen === 'issued' && issued) {
    return wrap(
      <TicketIssued
        ticket={issued}
        onDone={() => {
          setIssued(null);
          setScreen('home');
        }}
      />,
    );
  }
  if (screen === 'check') {
    return wrap(<CheckTicket readOnly={readOnly} onHome={() => setScreen('home')} />);
  }
  if (screen === 'appointment') {
    return wrap(
      <AppointmentCheckIn
        readOnly={readOnly}
        onIssued={(ticket) => {
          setIssued(ticket);
          setScreen('issued');
        }}
        onWalkIn={() => setScreen('walkin')}
        onCancel={() => setScreen('home')}
      />,
    );
  }

  const loading = bootstrap === null && !bootstrapError;
  const setupNeeded = bootstrap !== null && bootstrap.visitReasons.length === 0;
  const canTake = !loading && !bootstrapError && !setupNeeded;

  return wrap(
    <main className="screen kiosk-home">
      <section className="kiosk-home-lead">
        <div className="brand-lockup">
          <BrandMark />
          <span>VetQ Clinic</span>
        </div>
        <h1>{bootstrap?.clinicName ?? 'VetQ'}</h1>
        <p className="kiosk-home-copy">
          Take a ticket, check in for an appointment, or look up your place in line.
        </p>
        {loading && <p>Loading…</p>}
        {bootstrapError && (
          <>
            <p role="alert" className="kiosk-error">
              Kiosk cannot connect to the server. Please ask staff for help.
            </p>
            <TouchButton
              className="touch-button--secondary"
              loading={retrying}
              onClick={async () => {
                setRetrying(true);
                await loadBootstrap();
                setRetrying(false);
              }}
            >
              <KioskIcon name="refresh" />
              <span>Try again</span>
            </TouchButton>
          </>
        )}
        {setupNeeded && (
          <p role="alert" className="kiosk-error">
            Setup needed: ask staff to add visit reasons.
          </p>
        )}
        <div className="kiosk-actions kiosk-home-actions">
          <TouchButton
            className="kiosk-home-primary"
            disabled={!canTake || readOnly}
            disabledReason={
              readOnly
                ? 'Reconnecting to the server. Please ask staff for help.'
                : setupNeeded
                  ? 'Ask staff to add visit reasons before taking a ticket.'
                  : bootstrapError
                    ? 'The kiosk cannot reach the server. Try again or ask staff.'
                    : loading
                      ? 'Loading the kiosk.'
                      : undefined
            }
            onClick={() => setScreen('walkin')}
          >
            <KioskIcon name="ticket" />
            <span>Take a ticket</span>
          </TouchButton>
          <TouchButton
            className="touch-button--secondary"
            disabled={loading || bootstrapError || readOnly}
            disabledReason={
              readOnly
                ? 'Reconnecting to the server. Please ask staff for help.'
                : bootstrapError
                  ? 'The kiosk cannot reach the server. Try again or ask staff.'
                  : loading
                    ? 'Loading the kiosk.'
                    : undefined
            }
            onClick={() => setScreen('appointment')}
          >
            <KioskIcon name="calendar" />
            <span>I have an appointment</span>
          </TouchButton>
          <TouchButton
            className="touch-button--secondary"
            disabled={loading || bootstrapError || readOnly}
            disabledReason={
              readOnly
                ? 'Reconnecting to the server. Please ask staff for help.'
                : bootstrapError
                  ? 'The kiosk cannot reach the server. Try again or ask staff.'
                  : loading
                    ? 'Loading the kiosk.'
                    : undefined
            }
            onClick={() => setScreen('check')}
          >
            <KioskIcon name="search" />
            <span>Check my ticket</span>
          </TouchButton>
        </div>
      </section>
      <aside className="kiosk-home-aside" aria-label="How the queue works">
        <h2>How the queue works</h2>
        <ul className="kiosk-steps">
          <li>
            <span className="kiosk-step-tab kiosk-step-tab--blue" aria-hidden="true">
              1
            </span>
            <strong>Pick a visit reason</strong>
            <span>Tell us why you are here, then add your pet and your own name.</span>
          </li>
          <li>
            <span className="kiosk-step-tab kiosk-step-tab--ochre" aria-hidden="true">
              2
            </span>
            <strong>Watch the screen</strong>
            <span>Your ticket is called with the room to go to.</span>
          </li>
          <li>
            <span className="kiosk-step-tab kiosk-step-tab--red" aria-hidden="true">
              3
            </span>
            <strong>Check your place</strong>
            <span>Use the status lookup any time while you wait.</span>
          </li>
        </ul>
      </aside>
    </main>,
  );
}
