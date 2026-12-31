import type { NextTicket } from './types.ts';

export function NextUp({ next }: { next: NextTicket[] }) {
  if (next.length === 0) {
    return <p className="display-empty">No one is waiting.</p>;
  }
  return (
    <ol className="display-next-list" aria-label="Next tickets">
      {next.map((ticket) => (
        <li key={ticket.number} className="display-next-item">
          Ticket {ticket.number} · {ticket.petName}
        </li>
      ))}
    </ol>
  );
}
