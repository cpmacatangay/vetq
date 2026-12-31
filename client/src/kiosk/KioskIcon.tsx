import type { ReactNode } from 'react';

export type KioskIconName =
  | 'ticket'
  | 'calendar'
  | 'search'
  | 'check'
  | 'clock'
  | 'close'
  | 'arrow'
  | 'clipboard'
  | 'alert'
  | 'refresh'
  | 'megaphone'
  | 'backspace';

const ICONS: Record<KioskIconName, ReactNode> = {
  ticket: (
    <>
      <path d="M3 8a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v2a2 2 0 0 0 0 4v2a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-2a2 2 0 0 0 0-4z" />
      <path d="M14 6v12" />
    </>
  ),
  calendar: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M3 10h18M8 3v4M16 3v4" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </>
  ),
  check: <path d="m5 12 5 5L20 7" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  close: <path d="M6 6l12 12M18 6 6 18" />,
  arrow: <path d="M15 5l-7 7 7 7" />,
  clipboard: (
    <>
      <rect x="5" y="4" width="14" height="17" rx="2" />
      <path d="M9 4h6v3H9zM9 11h6M9 15h4" />
    </>
  ),
  alert: (
    <>
      <path d="M12 3 2 21h20z" />
      <path d="M12 10v5M12 18h.01" />
    </>
  ),
  refresh: (
    <>
      <path d="M20 11a8 8 0 1 0-2.3 6.3" />
      <path d="M20 5v6h-6" />
    </>
  ),
  backspace: (
    <>
      <path d="M21 5H9l-6 7 6 7h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2z" />
      <path d="m12 9 5 6M17 9l-5 6" />
    </>
  ),
  megaphone: (
    <>
      <path d="M4 10v4l12 5V5z" />
      <path d="M16 9a3 3 0 0 1 0 6M7 15v4h3" />
    </>
  ),
};

export function KioskIcon({ name }: { name: KioskIconName }) {
  return (
    <svg
      className="kiosk-icon"
      viewBox="0 0 24 24"
      width="28"
      height="28"
      aria-hidden="true"
      focusable="false"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {ICONS[name]}
    </svg>
  );
}
