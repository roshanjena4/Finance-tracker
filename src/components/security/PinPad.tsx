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

/**
 * Six-digit PIN entry (UI_DESIGN_GUIDELINES §18) with the phone's own number keyboard.
 *
 * A real password input (never shown: it sits invisibly over the dots) takes the digits, so
 * Android opens its numeric keyboard; only filled dots are drawn, never the digits. It is focused
 * when the screen opens, and tapping the dots opens the keyboard again if it was closed. A
 * hardware keyboard works the same way. Password managers are asked not to offer to save it.
 */
export function PinPad({ resetKey = 0, ...props }: PinPadProps) {
  // A new key remounts the pad: digits clear and the shake replays.
  return <PinPadInner key={resetKey} {...props} />;
}

function PinPadInner({ onComplete, disabled = false, shake = false, label }: Omit<PinPadProps, 'resetKey'>) {
  const [digits, setDigits] = useState('');
  const [focused, setFocused] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  // onComplete fires once per entry, from the change handler (never from a state updater).
  const completedRef = useRef(false);

  useEffect(() => {
    if (!disabled) inputRef.current?.focus();
  }, [disabled]);

  return (
    <div className="grid justify-items-center gap-4">
      <div className="relative">
        <div
          aria-hidden="true"
          className={cn('flex gap-3 p-3', shake && 'animate-[pin-shake_var(--dur-long)_var(--ease-out)]')}
        >
          {Array.from({ length: PIN_LENGTH }, (_, i) => (
            <span
              key={i}
              className={cn(
                'size-3.5 rounded-pill transition-colors duration-[var(--dur-micro)]',
                i < digits.length ? 'bg-ink' : 'shadow-[inset_0_0_0_2px_var(--color-field-edge)]',
                focused && i === digits.length && 'shadow-[inset_0_0_0_2px_var(--color-focus)]',
              )}
            />
          ))}
        </div>
        <input
          ref={inputRef}
          data-pin-input=""
          type="password"
          inputMode="numeric"
          pattern="[0-9]*"
          maxLength={PIN_LENGTH}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          data-lpignore="true"
          data-1p-ignore="true"
          aria-label={`${label}, ${String(PIN_LENGTH)} digits`}
          disabled={disabled}
          value={digits}
          onFocus={() => {
            setFocused(true);
          }}
          onBlur={() => {
            setFocused(false);
          }}
          onChange={(event) => {
            const next = event.target.value.replace(/\D/g, '').slice(0, PIN_LENGTH);
            setDigits(next);
            if (next.length === PIN_LENGTH && !completedRef.current) {
              completedRef.current = true;
              onComplete(next);
            }
          }}
          // Invisible, but covers the dots so a tap there focuses it and opens the keyboard.
          className="absolute inset-0 size-full cursor-pointer rounded-pill opacity-0 disabled:cursor-not-allowed"
        />
      </div>
      <p className="min-h-[1lh] text-sm text-muted" aria-live="polite">
        {disabled
          ? null
          : focused
            ? `${String(digits.length)} of ${String(PIN_LENGTH)} digits entered`
            : 'Tap the dots to enter your PIN'}
      </p>
    </div>
  );
}
