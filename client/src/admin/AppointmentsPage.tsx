import { AppointmentsPanel } from '../staff/AppointmentsPanel.tsx';

export function AppointmentsPage({ timeZone }: { timeZone?: string }) {
  return <AppointmentsPanel canManage timeZone={timeZone} />;
}
