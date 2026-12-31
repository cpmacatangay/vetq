import { useEffect, useRef, type ReactNode } from 'react';

export interface ModalProps {
  titleId: string;
  onClose: () => void;
  busy?: boolean;
  readOnly?: boolean;
  resetKey?: string | number | boolean;
  children: ReactNode;
}

export function Modal({
  titleId,
  onClose,
  busy = false,
  readOnly = false,
  resetKey,
  children,
}: ModalProps) {
  const ref = useRef<HTMLDivElement>(null);
  const stateRef = useRef({ onClose, busy, readOnly });
  stateRef.current = { onClose, busy, readOnly };

  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const root = ref.current;
    if (!root) return;
    const focusables = () =>
      [...root.querySelectorAll<HTMLElement>('button, select, input, a[href], [tabindex]')].filter(
        (el) => !(el as HTMLButtonElement).disabled && el.tabIndex !== -1,
      );
    (focusables()[0] ?? root).focus();

    const onKeyDown = (event: KeyboardEvent) => {
      const { onClose: close, busy: isBusy, readOnly: isReadOnly } = stateRef.current;
      if (event.key === 'Escape' && !isBusy && !isReadOnly) {
        event.preventDefault();
        close();
        return;
      }
      if (event.key !== 'Tab') return;
      const items = focusables();
      if (items.length === 0) {
        event.preventDefault();
        return;
      }
      const index = items.indexOf(document.activeElement as HTMLElement);
      if (event.shiftKey && index <= 0) {
        event.preventDefault();
        items[items.length - 1]!.focus();
      } else if (!event.shiftKey && index === items.length - 1) {
        event.preventDefault();
        items[0]!.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      previous?.focus();
    };
  }, [resetKey]);

  return (
    <div
      className="staff-dialog-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy && !readOnly) onClose();
      }}
    >
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="staff-dialog"
      >
        {children}
      </div>
    </div>
  );
}
