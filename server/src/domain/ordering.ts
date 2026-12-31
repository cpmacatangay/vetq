export interface OrderableTicket {
  priority: 'standard' | 'urgent';
  type: 'walk_in' | 'appointment';
  arrival_seq: number;
}

function urgentRank(ticket: OrderableTicket): number {
  return ticket.priority === 'urgent' ? 0 : 1;
}

function appointmentRank(ticket: OrderableTicket, appointmentsBeforeWalkins: boolean): number {
  if (
    appointmentsBeforeWalkins &&
    ticket.priority === 'standard' &&
    ticket.type === 'appointment'
  ) {
    return 0;
  }
  return 1;
}

export function compareQueueOrder(
  a: OrderableTicket,
  b: OrderableTicket,
  appointmentsBeforeWalkins: boolean,
): number {
  const urgent = urgentRank(a) - urgentRank(b);
  if (urgent !== 0) return urgent;
  const appt = appointmentRank(a, appointmentsBeforeWalkins) - appointmentRank(b, appointmentsBeforeWalkins);
  if (appt !== 0) return appt;
  return a.arrival_seq - b.arrival_seq;
}

export function sortByQueueOrder<T extends OrderableTicket>(
  tickets: readonly T[],
  appointmentsBeforeWalkins: boolean,
): T[] {
  return [...tickets].sort((a, b) => compareQueueOrder(a, b, appointmentsBeforeWalkins));
}
