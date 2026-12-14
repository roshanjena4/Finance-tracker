import { Delete } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { PIN_LENGTH } from '@/domain/security/pin-policy';
import { cn } from '@/utils/cn';

export interface PinPadProps {
  /** Called once all six digits are entered. Return value is ignored; clear with `resetKey`. */
  onComplete: (pin: string) => void;
  disabled?: boolean;
  /** Change this value to clear the entered digits (for example after a wrong PIN). */
  resetKey?: number;
  /** Shakes the dots once (wrong PIN). Skipped under reduced motion. */
  shake?: boolean;
  label: string;
}

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;

/**
 * Six-digit PIN entry (UI_DESIGN_GUIDELINES §18). Digits are never shown, only filled dots.
 * Works with the on-screen keypad and a hardware keyboard.
 */
export function PinPad({ resetKey = 0, ...props }: PinPadProps) {
  // A new key remounts the pad: digits clear and the shake replays.
  return <PinPadInner key={resetKey} {...props} />;
}

function PinPadInner({ onComplete, disabled = false, shake = false, label }: Omit<PinPadProps, 'resetKey'>) {
  const [digits, setDigitsState] = useState('');
  // The ref is the source of truth so fast taps never read a stale value, and onComplete is
  // called from the event handler (not a state updater, which StrictMode may run twice).
  const digitsRef = useRef('');
  const setDigits = (next: string) => {
    digitsRef.current = next;
    setDigitsState(next);
  };

  const press = (digit: string) => {
    if (disabled || digitsRef.current.length >= PIN_LENGTH) return;
    const next = digitsRef.current + digit;
    setDigits(next);
    if (next.length === PIN_LENGTH) onComplete(next);
  };
  const backspace = () => {
    if (!disabled) setDigits(digitsRef.current.slice(0, -1));
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (/^\d$/.test(event.key)) press(event.key);
      else if (event.key === 'Backspace') backspace();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  });

  const keyClass = cn(
    'grid h-16 place-items-center rounded-pill font-display text-lg tabular-nums',
    'transition-[background-color,transform] duration-[var(--dur-micro)] ease-[var(--ease-out)]',
    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
    'disabled:opacity-55',
  );

  return (
    <div className="grid justify-items-center gap-8">
      <div
        role="img"
        aria-label={`${label}: ${String(digits.length)} of ${String(PIN_LENGTH)} digits entered`}
        className={cn('flex gap-3', shake && 'animate-[pin-shake_var(--dur-long)_var(--ease-out)]')}
      >
        {Array.from({ length: PIN_LENGTH }, (_, i) => (
          <span
            key={i}
            className={cn(
              'size-3.5 rounded-pill transition-colors duration-[var(--dur-micro)]',
              i < digits.length ? 'bg-ink' : 'shadow-[inset_0_0_0_2px_var(--color-field-edge)]',
            )}
          />
        ))}
      </div>
      <div className="grid grid-cols-[repeat(3,72px)] gap-3">
        {KEYS.map((key) => (
          <button
            key={key}
            type="button"
            disabled={disabled}
            onClick={() => {
              press(key);
            }}
            className={cn(keyClass, 'bg-paper-3 hover:bg-rule active:scale-95')}
          >
            {key}
          </button>
        ))}
        <span aria-hidden="true" />
        <button
          type="button"
          disabled={disabled}
          onClick={() => {
            press('0');
          }}
          className={cn(keyClass, 'bg-paper-3 hover:bg-rule active:scale-95')}
        >
          0
        </button>
        <button
          type="button"
          aria-label="Delete last digit"
          disabled={disabled || digits.length === 0}
          onClick={backspace}
          className={cn(keyClass, 'text-ink-2 hover:bg-paper-3 active:scale-95')}
        >
          <Delete className="size-6" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
