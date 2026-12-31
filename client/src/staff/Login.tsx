import { SignInScreen } from '../shared/SignInScreen.tsx';

export interface LoginProps {
  onLogin: (username: string, password: string) => Promise<void>;
}

const STAFF_SCOPE = [
  'Call, recall and start the next visit',
  'Complete, skip, hold or cancel visits',
  'Add walk-ins and book appointments',
  'Review daily reports and export tickets',
];

export function Login({ onLogin }: LoginProps) {
  return (
    <SignInScreen
      context="Staff console"
      title="Staff sign in"
      copy="The front desk for a calmer waiting room. Call the next visit, keep appointments in order, and know how the day went."
      scope={STAFF_SCOPE}
      panelLabel="Staff sign in"
      idPrefix="login"
      note={
        <>
          Clinic administrator? <a href="/admin">Sign in to the admin console</a>.
        </>
      }
      onLogin={onLogin}
    />
  );
}
