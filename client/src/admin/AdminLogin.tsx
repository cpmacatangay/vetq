import { SignInScreen } from '../shared/SignInScreen.tsx';

export interface AdminLoginProps {
  onLogin: (username: string, password: string) => Promise<void>;
}

const ADMIN_SCOPE = [
  'Rooms, visit reasons and ticket-number prefixes',
  'Staff accounts, roles and access',
  'Clinic settings, appointments and announcements',
  'Audit log, ticket history and retained records',
];

export function AdminLogin({ onLogin }: AdminLoginProps) {
  return (
    <SignInScreen
      context="Clinic administration"
      title="Admin sign in"
      copy="Set up how the clinic queue runs and keep an eye on how it is used. This sign-in is only for administrator accounts."
      scope={ADMIN_SCOPE}
      panelLabel="Administrator sign in"
      idPrefix="admin"
      note={
        <>
          Not an administrator? <a href="/staff">Sign in to the staff console</a>.
        </>
      }
      onLogin={onLogin}
    />
  );
}
