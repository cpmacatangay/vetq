import { useState, type FormEvent, type ReactNode } from 'react';
import { BrandMark } from './BrandMark.tsx';
import { SheetBase } from './SheetBase.tsx';
import { TouchButton } from './TouchButton.tsx';

export interface SignInScreenProps {
  context: string;
  title: string;
  copy: string;
  scope: string[];
  panelLabel: string;
  idPrefix: string;
  note: ReactNode;
  onLogin: (username: string, password: string) => Promise<void>;
}

export function SignInScreen({
  context,
  title,
  copy,
  scope,
  panelLabel,
  idPrefix,
  note,
  onLogin,
}: SignInScreenProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting || !username.trim() || !password) return;
    setSubmitting(true);
    setError(null);
    try {
      await onLogin(username.trim(), password);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed');
      setSubmitting(false);
    }
  };

  return (
    <main className="screen signin-screen">
      <div className="signin-sheet">
        <header className="signin-header">
          <div className="brand-lockup">
            <BrandMark />
            <span>VetQ</span>
          </div>
          <span className="signin-context">{context}</span>
        </header>
        <div className="signin-body">
          <section className="signin-intro">
            <h1>{title}</h1>
            <p className="signin-copy">{copy}</p>
            <ul className="signin-scope">
              {scope.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </section>
          <section className="signin-panel" aria-label={panelLabel}>
            <span className="signin-panel__tab" aria-hidden="true">
              Sign in
            </span>
            <form className="signin-form" onSubmit={handleSubmit}>
              <label htmlFor={`${idPrefix}-username`}>Username</label>
              <input
                id={`${idPrefix}-username`}
                className="kiosk-input"
                value={username}
                required
                autoComplete="username"
                onChange={(event) => setUsername(event.target.value)}
              />
              <label htmlFor={`${idPrefix}-password`}>Password</label>
              <input
                id={`${idPrefix}-password`}
                className="kiosk-input"
                type="password"
                value={password}
                required
                autoComplete="current-password"
                onChange={(event) => setPassword(event.target.value)}
              />
              {error && (
                <p role="alert" className="staff-error">
                  {error}
                </p>
              )}
              {!submitting && (!username.trim() || !password) && (
                <p className="form-hint">Enter your username and password to sign in.</p>
              )}
              <TouchButton
                type="submit"
                loading={submitting}
                disabled={!username.trim() || !password}
                disabledReason={
                  !username.trim()
                    ? 'Enter your username to sign in.'
                    : !password
                      ? 'Enter your password to sign in.'
                      : undefined
                }
              >
                Sign in
              </TouchButton>
              <p className="signin-note">{note}</p>
            </form>
          </section>
        </div>
        <SheetBase label={context} note="Local clinic network" />
      </div>
    </main>
  );
}
