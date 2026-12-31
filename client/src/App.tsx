import { lazy, Suspense, type ReactNode } from 'react';
import { BrandMark } from './shared/BrandMark.tsx';
import { SheetBase } from './shared/SheetBase.tsx';

const AdminApp = lazy(() => import('./admin/AdminApp.tsx').then((m) => ({ default: m.AdminApp })));
const DisplayApp = lazy(() =>
  import('./display/DisplayApp.tsx').then((m) => ({ default: m.DisplayApp })),
);
const KioskApp = lazy(() => import('./kiosk/KioskApp.tsx').then((m) => ({ default: m.KioskApp })));
const StaffApp = lazy(() => import('./staff/StaffApp.tsx').then((m) => ({ default: m.StaffApp })));

function screen(node: ReactNode) {
  return (
    <Suspense fallback={<main className="screen screen--center"><p>Loading…</p></main>}>
      {node}
    </Suspense>
  );
}

export interface AppProps {
  pathname?: string;
}

const ROUTES = [
  {
    href: '/kiosk',
    title: 'Kiosk',
    description: 'Take a ticket, check in for an appointment, or look up your place in line.',
    action: 'Open kiosk',
    tab: 'K',
    tone: 'blue',
  },
  {
    href: '/display',
    title: 'Public display',
    description: 'The waiting-room screen showing who is called and which room to go to.',
    action: 'Open display',
    tab: 'D',
    tone: 'ochre',
  },
  {
    href: '/staff',
    title: 'Staff console',
    description: 'Call the next visitor, manage appointments and review the day’s reports.',
    action: 'Open staff console',
    tab: 'S',
    tone: 'red',
  },
  {
    href: '/admin',
    title: 'Admin',
    description: 'Rooms, visit reasons, users, clinic settings, audit log and history.',
    action: 'Open admin',
    tab: 'A',
    tone: 'ink',
  },
] as const;

export function App({ pathname = window.location.pathname }: AppProps) {
  switch (pathname) {
    case '/':
      return (
        <main className="screen landing-screen">
          <div className="landing-sheet">
            <header className="landing-header">
              <div className="brand-lockup">
                <BrandMark />
                <span>VetQ</span>
              </div>
              <span className="landing-context">Clinic queue</span>
            </header>
            <div className="landing-body">
              <div className="landing-intro">
                <h1>VetQ</h1>
                <p>
                  A calmer waiting room for pets and their people. Take a number, call the next
                  visit, and keep the whole clinic in step.
                </p>
              </div>
              <nav aria-label="Screens" className="route-grid">
                {ROUTES.map((route, index) => (
                  <a
                    key={route.href}
                    className="route-card"
                    href={route.href}
                    aria-labelledby={`route-title-${index}`}
                    aria-describedby={`route-desc-${index}`}
                  >
                    <span
                      className={`route-card__tab route-card__tab--${route.tone}`}
                      aria-hidden="true"
                    >
                      {route.tab}
                    </span>
                    <span className="route-card__title" id={`route-title-${index}`}>
                      {route.title}
                    </span>
                    <span className="route-card__desc" id={`route-desc-${index}`}>
                      {route.description}
                    </span>
                    <span className="route-card__action" aria-hidden="true">
                      {route.action}
                    </span>
                  </a>
                ))}
              </nav>
            </div>
            <SheetBase label="Clinic queue" note="Local clinic network" />
          </div>
        </main>
      );
    case '/kiosk':
      return screen(<KioskApp />);
    case '/display':
      return screen(<DisplayApp />);
    case '/staff':
    case '/login':
      return screen(<StaffApp />);
    case '/admin':
      return screen(<AdminApp />);
    default:
      return (
        <main className="screen">
          <h1>Not found</h1>
        </main>
      );
  }
}
