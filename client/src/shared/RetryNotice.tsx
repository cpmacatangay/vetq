import { TouchButton } from './TouchButton.tsx';

export interface RetryNoticeProps {
  message: string;
  onRetry: () => void;
}

export function RetryNotice({ message, onRetry }: RetryNoticeProps) {
  return (
    <div className="retry-notice">
      <p role="alert" className="staff-error">
        {message}
      </p>
      <TouchButton className="touch-button--secondary" onClick={onRetry}>
        Try again
      </TouchButton>
    </div>
  );
}
