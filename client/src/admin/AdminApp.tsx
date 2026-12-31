import { useEffect, useState } from 'react';
import { AppBase } from '../shared/AppBase.tsx';
import { BrandMark } from '../shared/BrandMark.tsx';
import { TouchButton } from '../shared/TouchButton.tsx';
import { useLiveRevision } from '../shared/useLiveRevision.ts';
import { useClinicTimezone } from '../shared/useClinicTimezone.ts';
import { useSession } from '../staff/useSession.ts';
import { AdminLogin } from './AdminLogin.tsx';
import { AppointmentsPage } from './AppointmentsPage.tsx';
import { AuditPage } from './AuditPage.tsx';
import { ReasonsPage } from './ReasonsPage.tsx';
import { RoomsPage } from './RoomsPage.tsx';
import { SettingsPage } from './SettingsPage.tsx';
import { UsersPage } from './UsersPage.tsx';
import '../staff/staff.css';
import './admin.css';

type AdminTab = 'rooms' | 'reasons' | 'users' | 'settings' | 'appointments' | 'audit';

const TABS: Array<{ id: AdminTab; label: string }> = [
  { id: 'rooms', label: 'Rooms' },
  { id: 'reasons', label: 'Visit reasons' },
  { id: 'users', label: 'Users' },
  { id: 'settings', label: 'Settings' },
  { id: 'appointments', label: 'Appointments' },
  { id: 'audit', label: 'Audit' },
];

const TAB_IDS = new Set<string>(TABS.map((entry) => entry.id));

function tabFromHash(): AdminTab {
  const hash = window.location.hash.slice(1);
  return TAB_IDS.has(hash) ? (hash as AdminTab) : 'rooms';
}

export function AdminApp() {
  const session = useSession();
  const live = useLiveRevision(() => undefined);
  const readOnly = !live.connected;
  const timeZone = useClinicTimezone();
  const [tab, setTab] = useState<AdminTab>(tabFromHash);

  useEffect(() => {
    const sync = () => setTab(tabFromHash());
    window.addEventListener('popstate', sync);
    window.addEventListener('hashchange', sync);
    return () => {
      window.removeEventListener('popstate', sync);
      window.removeEventListener('hashchange', sync);
    };
  }, []);

  const selectTab = (id: AdminTab) => {
    setTab(id);
    if (window.location.hash !== `#${id}`) {
      window.history.pushState(null, '', `#${id}`);
    }
  };

  if (session.loading) {
    return (
      <main className="screen">
        <p>Loading…</p>
      </main>
    );
  }
  if (!session.user) {
    return <AdminLogin onLogin={session.login} />;
  }
  if (session.user.role !== 'admin') {
    return (
      <main className="screen admin-denied-screen">
        <div className="admin-denied-sheet">
          <div className="brand-lockup">
            <BrandMark />
            <span>VetQ</span>
          </div>
          <h1>Admin</h1>
          <p role="alert" className="staff-error">
            Administrator access is required.
          </p>
          <p className="admin-denied-copy">
            You are signed in as {session.user.displayName} ({session.user.role}). Use the staff
            console for queue work, or sign out and sign in with an administrator account.
          </p>
          <div className="staff-actions">
            <a className="touch-button" href="/staff">
              Open staff console
            </a>
            <TouchButton className="touch-button--secondary" onClick={() => void session.logout()}>
              Sign out
            </TouchButton>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="screen staff-screen">
      <header className="staff-header app-topbar">
        <div className="brand-lockup">
          <BrandMark />
          <span>VetQ</span>
        </div>
        <h1>Admin</h1>
        <p className="staff-user">
          {session.user.displayName} · {session.user.role}
        </p>
        <TouchButton className="touch-button--secondary" onClick={() => void session.logout()}>
          Sign out
        </TouchButton>
      </header>
      {readOnly && (
        <p role="status" className="admin-reconnect">
          Reconnecting…
        </p>
      )}
      <nav className="admin-nav" aria-label="Admin sections">
        {TABS.map((entry) => (
          <TouchButton
            key={entry.id}
            className={
              entry.id === tab
                ? 'admin-tab admin-tab--active'
                : 'touch-button--secondary admin-tab'
            }
            aria-pressed={entry.id === tab}
            onClick={() => selectTab(entry.id)}
          >
            {entry.label}
          </TouchButton>
        ))}
      </nav>
      <fieldset className="admin-page-fieldset" disabled={readOnly}>
        {tab === 'rooms' && <RoomsPage />}
        {tab === 'reasons' && <ReasonsPage />}
        {tab === 'users' && <UsersPage />}
        {tab === 'settings' && <SettingsPage />}
        {tab === 'appointments' && <AppointmentsPage timeZone={timeZone} />}
        {tab === 'audit' && <AuditPage timeZone={timeZone} />}
      </fieldset>
      <AppBase status="Clinic administration" offline={readOnly} stats={['Local clinic network']} />
    </main>
  );
}
