import { KioskIcon } from './KioskIcon.tsx';

export interface OnScreenKeyboardProps {
  onKey: (key: string) => void;
  showDigits?: boolean;
}

const LETTER_ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
const DIGIT_ROW = '1234567890';

export function OnScreenKeyboard({ onKey, showDigits = false }: OnScreenKeyboardProps) {
  const rows = showDigits ? [...LETTER_ROWS, DIGIT_ROW] : LETTER_ROWS;
  return (
    <div className="osk" role="group" aria-label="On-screen keyboard">
      {rows.map((row) => (
        <div className="osk-row" key={row}>
          {[...row].map((ch) => (
            <button
              key={ch}
              type="button"
              className="touch-button osk-key"
              aria-label={`key ${ch}`}
              onClick={() => onKey(ch)}
            >
              {ch}
            </button>
          ))}
        </div>
      ))}
      <div className="osk-row">
        <button
          type="button"
          className="touch-button osk-key touch-button--secondary"
          aria-label="Space"
          onClick={() => onKey(' ')}
        >
          Space
        </button>
        <button
          type="button"
          className="touch-button osk-key touch-button--secondary"
          aria-label="Backspace"
          onClick={() => onKey('backspace')}
        >
          <KioskIcon name="backspace" />
        </button>
        <button
          type="button"
          className="touch-button osk-key touch-button--secondary"
          aria-label="Next field"
          onClick={() => onKey('next')}
        >
          Next field
        </button>
      </div>
    </div>
  );
}
