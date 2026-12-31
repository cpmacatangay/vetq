import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../api.ts';
import type { VisitReason } from '../kiosk/types.ts';
import { AppBase } from '../shared/AppBase.tsx';
import { BrandMark } from '../shared/BrandMark.tsx';
import { TouchButton } from '../shared/TouchButton.tsx';
import { useLiveRevision } from '../shared/useLiveRevision.ts';
import { useClinicTimezone } from '../shared/useClinicTimezone.ts';
import { AddWalkInForm } from './AddWalkInForm.tsx';
import { AppointmentsPanel, AppointmentsToday } from './AppointmentsPanel.tsx';
import { History } from './History.tsx';
import { Login } from './Login.tsx';
import { QueueBoard } from './QueueBoard.tsx';
import { Reports } from './Reports.tsx';
import { TicketDetail } from './TicketDetail.tsx';
import { useSession } from './useSession.ts';
import type { QueueSnapshot, StaffUser } from './types.ts';
import './staff.css';

export function StaffApp() {
  const session = useSession();
  if (session.loading) {
    return (
      <main className="screen">
        <p>Loading…</p>
      </main>
    );
  }
  if (!session.user) {
    return <Login onLogin={session.login} />;
  }
  return <StaffConsole user={session.user} onLogout={() => void session.logout()} />;
}

function StaffConsole({ user, onLogout }: { user: StaffUser; onLogout: () => void }) {
  const [snapshot, setSnapshot] = useState<QueueSnapshot | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [reasons, setReasons] = useState<VisitReason[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const timeZone = useClinicTimezone();

  const loadQueue = useCallback(async () => {
    try {
      setSnapshot(await apiFetch<QueueSnapshot>('/api/queue'));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load the queue');
    }
  }, []);

  useEffect(() => {
    void loadQueue();
  }, [loadQueue]);

  const live = useLiveRevision(() => {
    void loadQueue();
    setRefreshKey((key) => key + 1);
  });
  const readOnly = !live.connected;
  const calledCount =
    snapshot === null
      ? null
      : snapshot.rooms.reduce(
          (count, room) => count + room.activeTickets.filter((ticket) => ticket.status === 'called').length,
          0,
        );

  const onChanged = useCallback(() => {
    setRefreshKey((key) => key + 1);
    void loadQueue();
  }, [loadQueue]);

  const openAdd = async () => {
    setShowAdd(true);
    if (reasons === null) {
      try {
        const bootstrap = await apiFetch<{ visitReasons: VisitReason[] }>('/api/kiosk/bootstrap');
        setReasons(bootstrap.visitReasons);
      } catch {
        setReasons([]);
      }
    }
  };

  return (
    <main className="screen staff-screen">
      <header className="staff-header app-topbar">
        <div className="brand-lockup">
          <BrandMark />
          <span>VetQ</span>
        </div>
        <h1>Staff console</h1>
        <p className="staff-user">
          {user.displayName} · {user.role}
        </p>
        <TouchButton className="touch-button--secondary" onClick={onLogout}>
          Sign out
        </TouchButton>
      </header>
      {readOnly && (
        <p role="status" className="staff-reconnect">
          Reconnecting…
        </p>
      )}
      {error && (
        <p role="alert" className="staff-error">
          {error}
        </p>
      )}
      {snapshot === null ? (
        <p>Loading…</p>
      ) : (
        <div className="staff-layout">
          <div className="staff-col staff-col--main">
            <AppointmentsToday timeZone={timeZone} />
            <QueueBoard
              snapshot={snapshot}
              user={user}
              selectedTicketId={selectedId}
              onSelectTicket={setSelectedId}
              onChanged={onChanged}
              onOpenAddWalkIn={() => void openAdd()}
              readOnly={readOnly}
            />
            <Reports timeZone={timeZone} />
          </div>
          <div className="staff-col staff-col--side">
            {showAdd && (
              <AddWalkInForm
                reasons={reasons}
                readOnly={readOnly}
                onCreated={() => {
                  setShowAdd(false);
                  onChanged();
                }}
                onCancel={() => setShowAdd(false)}
              />
            )}
            {selectedId !== null && (
              <TicketDetail
                ticketId={selectedId}
                user={user}
                refreshKey={refreshKey}
                onChanged={onChanged}
                rooms={snapshot.rooms}
                readOnly={readOnly}
                timeZone={timeZone}
              />
            )}
            <AppointmentsPanel
              canManage={user.role === 'receptionist' || user.role === 'admin'}
              submitClassName="touch-button--secondary"
              readOnly={readOnly}
              timeZone={timeZone}
            />
            <History
              refreshKey={refreshKey}
              timeZone={timeZone}
              selectedTicketId={selectedId}
              onSelectTicket={setSelectedId}
            />
          </div>
        </div>
      )}
      <AppBase
        status="Queue synced"
        offline={readOnly}
        stats={
          snapshot && calledCount !== null
            ? [
                `${snapshot.waiting.length} waiting`,
                `${calledCount} called`,
                `${snapshot.inService.length} in service`,
              ]
            : undefined
        }
      />
    </main>
  );
}
