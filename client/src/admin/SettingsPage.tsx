import { useEffect, useState, type FormEvent } from 'react';
import { apiFetch } from '../api.ts';
import { TouchButton } from '../shared/TouchButton.tsx';
import type { AdminSettings } from './types.ts';

export function SettingsPage() {
  const [settings, setSettings] = useState<AdminSettings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await apiFetch<{ settings: AdminSettings }>('/api/admin/settings');
        if (!cancelled) setSettings(res.settings);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Could not load settings');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const update = (key: keyof AdminSettings, value: string) => {
    setSettings((current) => (current ? { ...current, [key]: value } : current));
    setSaved(false);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || !settings) return;
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      const res = await apiFetch<{ settings: AdminSettings }>('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({ settings }),
      });
      setSettings(res.settings);
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save settings');
    } finally {
      setBusy(false);
    }
  };

  if (!settings) {
    return (
      <section className="card admin-page" aria-label="Settings">
        <h2>Settings</h2>
        {error ? (
          <p role="alert" className="staff-error">
            {error}
          </p>
        ) : (
          <p>Loading…</p>
        )}
      </section>
    );
  }

  return (
    <section className="card admin-page" aria-label="Settings">
      <h2>Settings</h2>
      <form className="staff-form" onSubmit={submit}>
        <label htmlFor="setting-timezone">Clinic timezone</label>
        <input
          id="setting-timezone"
          className="kiosk-input"
          value={settings.clinic_timezone}
          required
          onChange={(event) => update('clinic_timezone', event.target.value)}
        />
        <label htmlFor="setting-open">Opens at</label>
        <input
          id="setting-open"
          className="kiosk-input"
          value={settings.operating_hours_open}
          required
          onChange={(event) => update('operating_hours_open', event.target.value)}
        />
        <label htmlFor="setting-close">Closes at</label>
        <input
          id="setting-close"
          className="kiosk-input"
          value={settings.operating_hours_close}
          required
          onChange={(event) => update('operating_hours_close', event.target.value)}
        />
        <label htmlFor="setting-appointments" className="admin-check">
          <input
            id="setting-appointments"
            type="checkbox"
            checked={settings.appointments_before_walkins === 'true'}
            onChange={(event) =>
              update('appointments_before_walkins', event.target.checked ? 'true' : 'false')
            }
          />{' '}
          Appointments before walk-ins
        </label>
        <label htmlFor="setting-announcements" className="admin-check">
          <input
            id="setting-announcements"
            type="checkbox"
            checked={settings.announcements_enabled === 'true'}
            onChange={(event) =>
              update('announcements_enabled', event.target.checked ? 'true' : 'false')
            }
          />{' '}
          Announcements enabled
        </label>
        {error && (
          <p role="alert" className="staff-error">
            {error}
          </p>
        )}
        {saved && <p role="status">Settings saved.</p>}
        <TouchButton type="submit" loading={busy}>
          Save settings
        </TouchButton>
      </form>
    </section>
  );
}
