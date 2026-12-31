const TICKET_STATUS_LABELS: Record<string, string> = {
  waiting: 'Waiting',
  called: 'Called',
  in_service: 'In service',
  on_hold: 'On hold',
  completed: 'Completed',
  skipped: 'Skipped',
  no_show: 'No-show',
  cancelled: 'Cancelled',
};

const APPOINTMENT_STATUS_LABELS: Record<string, string> = {
  booked: 'Booked',
  checked_in: 'Checked in',
  no_show: 'No-show',
  cancelled: 'Cancelled',
};

const EVENT_ACTION_LABELS: Record<string, string> = {
  created: 'Created',
  called: 'Called',
  recalled: 'Recalled',
  started: 'Started',
  completed: 'Completed',
  skipped: 'Skipped',
  no_show: 'No-show',
  held: 'Held',
  returned: 'Returned',
  cancelled: 'Cancelled',
  transferred: 'Transferred',
  priority_changed: 'Priority changed',
};

export function ticketStatusLabel(status: string): string {
  return TICKET_STATUS_LABELS[status] ?? status;
}

export function appointmentStatusLabel(status: string): string {
  return APPOINTMENT_STATUS_LABELS[status] ?? status;
}

export function ticketEventLabel(action: string): string {
  return EVENT_ACTION_LABELS[action] ?? action;
}

const AUDIT_ACTION_LABELS: Record<string, string> = {
  login: 'Signed in',
  logout: 'Signed out',
  room_created: 'Room added',
  room_updated: 'Room updated',
  visit_reason_created: 'Visit reason added',
  visit_reason_updated: 'Visit reason updated',
  user_created: 'User added',
  user_updated: 'User updated',
  settings_updated: 'Settings updated',
  appointment_created: 'Appointment added',
  appointment_status_changed: 'Appointment status changed',
  appointment_checked_in: 'Appointment checked in',
  ticket_created: 'Ticket issued',
  ticket_called: 'Ticket called',
  ticket_recalled: 'Ticket recalled',
  ticket_started: 'Service started',
  ticket_completed: 'Ticket completed',
  ticket_skipped: 'Ticket skipped',
  ticket_no_show: 'Ticket marked no-show',
  ticket_held: 'Ticket held',
  ticket_returned: 'Ticket returned',
  ticket_cancelled: 'Ticket cancelled',
  ticket_transferred: 'Ticket transferred',
  ticket_priority_changed: 'Ticket priority changed',
  tickets_deleted: 'Ticket history deleted',
  tickets_archived: 'Day tickets archived',
};

export function auditActionLabel(action: string): string {
  const label = AUDIT_ACTION_LABELS[action];
  if (label) return label;
  const words = action.replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export const AUDIT_ACTION_OPTIONS = Object.keys(AUDIT_ACTION_LABELS).map((value) => ({
  value,
  label: auditActionLabel(value),
}));
