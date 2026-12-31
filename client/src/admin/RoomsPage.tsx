import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { apiFetch } from '../api.ts';
import { RetryNotice } from '../shared/RetryNotice.tsx';
import { TouchButton } from '../shared/TouchButton.tsx';
import type { AdminRoom } from './types.ts';

export function RoomsPage() {
  const [rooms, setRooms] = useState<AdminRoom[] | null>(null);
  const [name, setName] = useState('');
  const [type, setType] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const busy = busyKey !== null;

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const res = await apiFetch<{ rooms: AdminRoom[] }>('/api/admin/rooms');
      setRooms(res.rooms);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Could not load rooms');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || !name.trim()) return;
    setBusyKey('add');
    setError(null);
    try {
      await apiFetch('/api/admin/rooms', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          ...(type.trim() ? { type: type.trim() } : {}),
        }),
      });
      setName('');
      setType('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add the room');
    } finally {
      setBusyKey(null);
    }
  };

  const patch = async (
    room: AdminRoom,
    changes: Partial<Pick<AdminRoom, 'name' | 'active'>>,
    key: string,
  ) => {
    if (busy) return;
    setBusyKey(key);
    setError(null);
    try {
      await apiFetch(`/api/admin/rooms/${room.id}`, {
        method: 'PATCH',
        body: JSON.stringify(changes),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update the room');
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <section className="card admin-page" aria-label="Rooms">
      <h2>Rooms</h2>
      <form className="staff-form" onSubmit={submit}>
        <label htmlFor="room-name">Room name</label>
        <input
          id="room-name"
          className="kiosk-input"
          required
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <label htmlFor="room-type">Room type (optional)</label>
        <input
          id="room-type"
          className="kiosk-input"
          value={type}
          onChange={(event) => setType(event.target.value)}
        />
        {!name.trim() && <p className="form-hint">Enter a room name to add it.</p>}
        <TouchButton
          type="submit"
          loading={busyKey === 'add'}
          disabled={!name.trim()}
          disabledReason={!name.trim() ? 'Enter a room name to add it.' : undefined}
        >
          Add room
        </TouchButton>
      </form>
      {error && (
        <p role="alert" className="staff-error">
          {error}
        </p>
      )}
      {rooms === null ? (
        loadError ? (
          <RetryNotice message={loadError} onRetry={() => void load()} />
        ) : (
          <p>Loading…</p>
        )
      ) : (
        <>
          {loadError && <RetryNotice message={loadError} onRetry={() => void load()} />}
          <ul className="admin-list">
            {rooms.map((room) => (
              <li key={room.id}>
                {room.name}
                {room.type ? ` · ${room.type}` : ''} · {room.active ? 'active' : 'inactive'}{' '}
                <RoomRename
                  room={room}
                  loading={busyKey === `rename-${room.id}`}
                  busy={busy && busyKey !== `rename-${room.id}`}
                  onRename={(newName) => void patch(room, { name: newName }, `rename-${room.id}`)}
                />
                <TouchButton
                  className="touch-button--secondary"
                  loading={busyKey === `toggle-${room.id}`}
                  disabled={busy && busyKey !== `toggle-${room.id}`}
                  disabledReason={busy ? 'Please wait for the current change to finish.' : undefined}
                  onClick={() => void patch(room, { active: !room.active }, `toggle-${room.id}`)}
                >
                  {room.active ? 'Deactivate' : 'Activate'}
                </TouchButton>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function RoomRename({
  room,
  busy,
  loading,
  onRename,
}: {
  room: AdminRoom;
  busy: boolean;
  loading: boolean;
  onRename: (name: string) => void;
}) {
  const [draft, setDraft] = useState(room.name);
  return (
    <>
      <input
        className="kiosk-input admin-inline-input"
        aria-label={`New name for ${room.name}`}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
      />
      {!busy && (!draft.trim() || draft.trim() === room.name) && (
        <span className="form-hint">{!draft.trim() ? 'Enter a name.' : 'Unchanged'}</span>
      )}
      <TouchButton
        className="touch-button--secondary"
        loading={loading}
        disabled={!draft.trim() || draft.trim() === room.name || busy}
        disabledReason={
          busy
            ? 'Please wait for the current change to finish.'
            : !draft.trim()
              ? 'Enter a room name to save.'
              : draft.trim() === room.name
                ? 'The name is unchanged.'
                : undefined
        }
        onClick={() => onRename(draft.trim())}
      >
        Save name
      </TouchButton>
    </>
  );
}
