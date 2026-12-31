import { useState } from 'react';
import { ApiError, apiFetch } from '../api.ts';
import { Modal } from '../shared/Modal.tsx';
import { ticketStatusLabel } from '../shared/labels.ts';
import { TouchButton } from '../shared/TouchButton.tsx';
import type { OccupiedRoomDetails, RoomWithActive } from './types.ts';

export interface TransferDialogProps {
  ticketId: number;
  ticketNumber: string;
  currentRoomId: number | null;
  rooms: RoomWithActive[];
  onTransferred: () => void;
  onClose: () => void;
  readOnly?: boolean;
}

export function TransferDialog({
  ticketId,
  ticketNumber,
  currentRoomId,
  rooms,
  onTransferred,
  onClose,
  readOnly = false,
}: TransferDialogProps) {
  const [selectedRoomId, setSelectedRoomId] = useState('');
  const [occupied, setOccupied] = useState<OccupiedRoomDetails | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const targets = rooms.filter((room) => room.active && room.id !== currentRoomId);

  const runTransfer = async (confirm: boolean) => {
    if (readOnly || busy || !selectedRoomId) return;
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/api/tickets/${ticketId}/transfer`, {
        method: 'POST',
        body: JSON.stringify(
          confirm
            ? { roomId: Number(selectedRoomId), confirmOccupied: true }
            : { roomId: Number(selectedRoomId) },
        ),
      });
      onTransferred();
      onClose();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'ROOM_OCCUPIED' && err.details) {
        setOccupied(err.details as OccupiedRoomDetails);
      } else {
        setError(err instanceof Error ? err.message : 'Could not transfer the ticket');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      titleId="transfer-title"
      onClose={onClose}
      busy={busy}
      readOnly={readOnly}
      resetKey={occupied ? 'occupied' : 'select'}
    >
      <h2 id="transfer-title">Transfer ticket {ticketNumber}</h2>
      {occupied ? (
        <>
          <p>{occupied.room.name} already has tickets:</p>
          <ul>
            {occupied.activeTickets.map((ticket) => (
              <li key={ticket.id}>
                Ticket {ticket.number} · {ticket.petName} ({ticketStatusLabel(ticket.status)})
              </li>
            ))}
          </ul>
          <div className="staff-actions">
            <TouchButton
              onClick={() => void runTransfer(true)}
              loading={busy}
              disabled={readOnly}
              disabledReason={readOnly ? 'Reconnecting to the server. Actions return when the connection is back.' : undefined}
            >
              Transfer anyway
            </TouchButton>
            <TouchButton
              className="touch-button--ghost"
              onClick={onClose}
              disabled={busy}
              disabledReason={busy ? 'Please wait for the transfer to finish.' : undefined}
            >
              Cancel
            </TouchButton>
          </div>
        </>
      ) : (
        <>
          <label htmlFor="transfer-room">Transfer to</label>
          <select
            id="transfer-room"
            className="kiosk-input"
            value={selectedRoomId}
            disabled={readOnly || busy}
            onChange={(event) => setSelectedRoomId(event.target.value)}
          >
            <option value="" disabled>
              Select room…
            </option>
            {targets.map((room) => (
              <option key={room.id} value={room.id}>
                {room.name}
              </option>
            ))}
          </select>
          {targets.length === 0 && <p>No other active rooms available.</p>}
          {!readOnly && targets.length > 0 && !selectedRoomId && (
            <p className="form-hint">Choose a room to transfer the ticket to.</p>
          )}
          {error && (
            <p role="alert" className="staff-error">
              {error}
            </p>
          )}
          <div className="staff-actions">
            <TouchButton
              onClick={() => void runTransfer(false)}
              loading={busy}
              disabled={readOnly || !selectedRoomId}
              disabledReason={
                readOnly
                  ? 'Reconnecting to the server. Actions return when the connection is back.'
                  : !selectedRoomId
                    ? 'Choose a room to transfer the ticket to.'
                    : undefined
              }
            >
              Transfer
            </TouchButton>
            <TouchButton
              className="touch-button--ghost"
              onClick={onClose}
              disabled={busy}
              disabledReason={busy ? 'Please wait for the transfer to finish.' : undefined}
            >
              Cancel
            </TouchButton>
          </div>
        </>
      )}
    </Modal>
  );
}
