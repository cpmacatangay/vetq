import { Modal } from '../shared/Modal.tsx';
import { ticketStatusLabel } from '../shared/labels.ts';
import { TouchButton } from '../shared/TouchButton.tsx';
import type { RoomActiveTicket } from './types.ts';

export interface OccupiedRoomDialogProps {
  roomName: string;
  activeTickets: RoomActiveTicket[];
  onConfirm: () => void;
  onCancel: () => void;
  busy?: boolean;
  readOnly?: boolean;
}

export function OccupiedRoomDialog({
  roomName,
  activeTickets,
  onConfirm,
  onCancel,
  busy,
  readOnly = false,
}: OccupiedRoomDialogProps) {
  return (
    <Modal titleId="occupied-room-title" onClose={onCancel} busy={busy} readOnly={readOnly}>
      <h2 id="occupied-room-title">{roomName} already has tickets</h2>
      <ul>
        {activeTickets.map((ticket) => (
          <li key={ticket.id}>
            Ticket {ticket.number} · {ticket.petName} ({ticketStatusLabel(ticket.status)})
          </li>
        ))}
      </ul>
      <div className="staff-actions">
        <TouchButton
          onClick={onConfirm}
          loading={busy}
          disabled={readOnly}
          disabledReason={readOnly ? 'Reconnecting to the server. Actions return when the connection is back.' : undefined}
        >
          Call anyway
        </TouchButton>
        <TouchButton
          className="touch-button--ghost"
          onClick={onCancel}
          disabled={busy}
          disabledReason={busy ? 'Please wait for the room check to finish.' : undefined}
        >
          Cancel
        </TouchButton>
      </div>
    </Modal>
  );
}
