import type { CalledTicket } from './types.ts';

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

export function NowServing({ called }: { called: CalledTicket[] }) {
  if (called.length === 0) {
    return <p className="display-empty">No one is being called right now.</p>;
  }
  return (
    <ul className="display-called-list" aria-label="Called tickets">
      {called.map((ticket) => {
        const prefix = /^[A-Za-z]+/.exec(ticket.number)?.[0]?.charAt(0).toUpperCase() ?? '#';
        return (
          <li key={`${ticket.number}-${ticket.calledAt}`} className="display-called-item">
            <span
              className={`display-called-tab display-called-tab--${prefixTone(prefix)}`}
              aria-hidden="true"
            >
              {prefix}
            </span>
            <span className="display-ticket-number">Ticket {ticket.number}</span>
            <span className="display-pet">{ticket.petName}</span>
            <span className="display-room">{ticket.roomName}</span>
          </li>
        );
      })}
    </ul>
  );
}
