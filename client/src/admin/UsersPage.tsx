import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { apiFetch } from '../api.ts';
import { RetryNotice } from '../shared/RetryNotice.tsx';
import { TouchButton } from '../shared/TouchButton.tsx';
import type { AdminUser } from './types.ts';

const ROLES: AdminUser['role'][] = ['receptionist', 'clinical', 'admin'];

export function UsersPage() {
  const [users, setUsers] = useState<AdminUser[] | null>(null);
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [role, setRole] = useState<AdminUser['role']>('receptionist');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const busy = busyKey !== null;

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const res = await apiFetch<{ users: AdminUser[] }>('/api/admin/users');
      setUsers(res.users);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Could not load users');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || !username.trim() || !displayName.trim() || !password) return;
    setBusyKey('add');
    setError(null);
    try {
      await apiFetch('/api/admin/users', {
        method: 'POST',
        body: JSON.stringify({
          username: username.trim(),
          displayName: displayName.trim(),
          role,
          password,
        }),
      });
      setUsername('');
      setDisplayName('');
      setPassword('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add the user');
    } finally {
      setBusyKey(null);
    }
  };

  const update = async (
    user: AdminUser,
    changes: { active?: boolean; role?: AdminUser['role'] },
    key: string,
  ) => {
    if (busy) return;
    setBusyKey(key);
    setError(null);
    try {
      await apiFetch(`/api/admin/users/${user.id}`, {
        method: 'PATCH',
        body: JSON.stringify(changes),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update the user');
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <section className="card admin-page" aria-label="Users">
      <h2>Users</h2>
      <form className="staff-form" onSubmit={submit}>
        <label htmlFor="user-username">Username</label>
        <input
          id="user-username"
          className="kiosk-input"
          required
          value={username}
          autoComplete="off"
          onChange={(event) => setUsername(event.target.value)}
        />
        <label htmlFor="user-display">Display name</label>
        <input
          id="user-display"
          className="kiosk-input"
          required
          value={displayName}
          autoComplete="off"
          onChange={(event) => setDisplayName(event.target.value)}
        />
        <label htmlFor="user-role">Role</label>
        <select
          id="user-role"
          className="kiosk-input"
          value={role}
          onChange={(event) => setRole(event.target.value as AdminUser['role'])}
        >
          {ROLES.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>
        <label htmlFor="user-password">Password</label>
        <input
          id="user-password"
          className="kiosk-input"
          type="password"
          value={password}
          required
          minLength={8}
          aria-describedby="user-password-hint"
          autoComplete="new-password"
          onChange={(event) => setPassword(event.target.value)}
        />
        <p id="user-password-hint" className="field-hint">
          At least 8 characters.
        </p>
        {(!username.trim() || !displayName.trim() || !password) && (
          <p className="form-hint">
            Enter a username, display name and a password of at least 8 characters.
          </p>
        )}
        <TouchButton
          type="submit"
          loading={busyKey === 'add'}
          disabled={!username.trim() || !displayName.trim() || !password}
          disabledReason={
            !username.trim()
              ? 'Enter a username.'
              : !displayName.trim()
                ? 'Enter a display name.'
                : !password
                  ? 'Enter a password of at least 8 characters.'
                  : undefined
          }
        >
          Add user
        </TouchButton>
      </form>
      {error && (
        <p role="alert" className="staff-error">
          {error}
        </p>
      )}
      {users === null ? (
        loadError ? (
          <RetryNotice message={loadError} onRetry={() => void load()} />
        ) : (
          <p>Loading…</p>
        )
      ) : (
        <>
          {loadError && <RetryNotice message={loadError} onRetry={() => void load()} />}
          <ul className="admin-list">
            {users.map((user) => (
              <li key={user.id}>
                {user.username} · {user.displayName} · {user.role} · {user.active ? 'active' : 'inactive'}{' '}
                <select
                  className="kiosk-input admin-inline-input"
                  aria-label={`Role for ${user.username}`}
                  value={user.role}
                  disabled={busy}
                  onChange={(event) =>
                    void update(
                      user,
                      { role: event.target.value as AdminUser['role'] },
                      `role-${user.id}`,
                    )
                  }
                >
                  {ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
                <TouchButton
                  className="touch-button--secondary"
                  loading={busyKey === `active-${user.id}`}
                  disabled={busy && busyKey !== `active-${user.id}`}
                  disabledReason={busy ? 'Please wait for the current change to finish.' : undefined}
                  onClick={() => void update(user, { active: !user.active }, `active-${user.id}`)}
                >
                  {user.active ? 'Deactivate' : 'Activate'}
                </TouchButton>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
