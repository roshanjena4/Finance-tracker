import { useState } from 'react';
import { Banner } from '@/components/common/Banner';
import { PinPad } from '@/components/security/PinPad';
import { PIN_PROBLEM_TEXT, checkNewPin } from '@/domain/security/pin-policy';

/**
 * Choose a new 6-digit PIN, then enter it again. Calls onChosen with the confirmed PIN.
 * Used by setup, PIN change and recovery.
 */
export function NewPinSteps({ onChosen, busy = false }: { onChosen: (pin: string) => void; busy?: boolean }) {
  const [first, setFirst] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [resetKey, setResetKey] = useState(0);

  const clear = () => {
    setResetKey((k) => k + 1);
  };

  return (
    <div className="grid gap-6">
      <p className="text-center font-medium">
        {first === null ? 'Choose a 6-digit PIN' : 'Enter the same PIN again'}
      </p>
      <div className="min-h-12">
        {error ? (
          <Banner tone="error" live>
            {error}
          </Banner>
        ) : null}
      </div>
      <PinPad
        label={first === null ? 'New PIN' : 'Confirm PIN'}
        resetKey={resetKey}
        disabled={busy}
        shake={error !== null}
        onComplete={(pin) => {
          if (first === null) {
            const problem = checkNewPin(pin);
            if (problem) {
              setError(PIN_PROBLEM_TEXT[problem]);
              clear();
              return;
            }
            setError(null);
            setFirst(pin);
            clear();
            return;
          }
          if (pin !== first) {
            setError('The two PINs did not match. Choose your PIN again.');
            setFirst(null);
            clear();
            return;
          }
          setError(null);
          onChosen(pin);
        }}
      />
    </div>
  );
}
