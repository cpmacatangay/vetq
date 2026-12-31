import type { ButtonHTMLAttributes, ReactNode } from 'react';

export interface TouchButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Shows a spinner in place of the label while keeping the button width and action name. */
  loading?: boolean;
  /** Explains why the button is unavailable (title + accessible description). */
  disabledReason?: string;
  children?: ReactNode;
}

export function TouchButton({
  className = '',
  type = 'button',
  loading = false,
  disabled = false,
  disabledReason,
  children,
  title,
  ...rest
}: TouchButtonProps) {
  const unavailable = disabled || loading;
  return (
    <button
      {...rest}
      type={type}
      className={`touch-button ${loading ? 'touch-button--loading' : ''} ${className}`.trim().replace(/\s+/g, ' ')}
      disabled={unavailable}
      aria-busy={loading || undefined}
      title={(unavailable && disabledReason) || title}
      aria-description={unavailable && disabledReason ? disabledReason : undefined}
    >
      <span className="touch-button__content">{children}</span>
      {loading ? <span className="touch-button__spinner" aria-hidden="true" /> : null}
    </button>
  );
}
