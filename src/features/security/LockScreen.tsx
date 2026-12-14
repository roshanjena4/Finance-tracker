import { useState } from 'react';
import { useSecurity } from '@/app/security/security-context';
import { Banner } from '@/components/common/Banner';
import { Button } from '@/components/common/Button';
import { Spinner } from '@/components/common/Spinner';
import { PinPad } from '@/components/security/PinPad';
import { RecoveryKeyInput } from '@/components/security/RecoveryKeyInput';
import { NewPinSteps } from './NewPinSteps';
import { SecurityLayout } from './SecurityLayout';
import { formatWait, useCountdown } from './use-countdown';

function attemptsText(left: number): string {
  if (left === 0) return 'Wrong PIN.';
  return `Wrong PIN. ${String(left)} ${left === 1 ? 'attempt' : 'attempts'} left before a wait.`;
}

export function LockScreen({ initialWaitMs }: { initialWaitMs: number }) {
  const { service, refresh } = useSecurity();
  const [deadline, setDeadline] = useState(() => Date.now() + initialWaitMs);
  const left = useCountdown(deadline);
  const [message, setMessage] = useState<string | null>(null);
  const [resetKey, setResetKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<'pin' | 'forgot'>('pin');

  if (mode === 'forgot') {
    return (
      <ForgotPin
        onCancel={() => {
          setMode('pin');
        }}
      />
    );
  }

  const lockedOut = left > 0;

  return (
    <SecurityLayout title="Enter your PIN">
      <div className="min-h-12" aria-live="polite">
        {lockedOut ? (
          <Banner tone="warn">Too many attempts. Try again in {formatWait(left)}.</Banner>
        ) : message ? (
          <Banner tone="error">{message}</Banner>
        ) : null}
      </div>
      <PinPad
        label="PIN"
        disabled={busy || lockedOut}
        resetKey={resetKey}
        shake={message !== null}
        onComplete={(pin) => {
          setBusy(true);
          service
            .unlock(pin)
            .then(async (result) => {
              if (result.ok) {
                await refresh();
                return;
              }
              setResetKey((k) => k + 1);
              if (result.reason === 'wrong-pin') {
                setMessage(attemptsText(result.attemptsBeforeWait));
                setDeadline(Date.now() + result.waitMs);
              } else if (result.reason === 'locked-out') {
                setDeadline(Date.now() + result.waitMs);
              }
              setBusy(false);
            })
            .catch(() => {
              setMessage('The app could not check your PIN. Try again.');
              setResetKey((k) => k + 1);
              setBusy(false);
            });
        }}
      />
      {busy ? (
        <p role="status" className="flex items-center justify-center gap-2 text-sm text-muted">
          <Spinner /> Checking
        </p>
      ) : null}
      <Button
        variant="text"
        className="justify-self-center"
        onClick={() => {
          setMode('forgot');
        }}
      >
        Forgot PIN?
      </Button>
    </SecurityLayout>
  );
}

function ForgotPin({ onCancel }: { onCancel: () => void }) {
  const { service, refresh } = useSecurity();
  const [key, setKey] = useState('');
  const [error, setError] = useState<string | undefined>(undefined);
  const [step, setStep] = useState<'key' | 'pin'>('key');
  const [busy, setBusy] = useState(false);

  if (step === 'pin') {
    return (
      <SecurityLayout title="Choose a new PIN">
        {error ? (
          <Banner tone="error" live>
            {error}
          </Banner>
        ) : null}
        <NewPinSteps
          busy={busy}
          onChosen={(pin) => {
            setBusy(true);
            service
              .resetPinWithRecoveryKey(key, pin)
              .then(async (result) => {
                if (result.ok) {
                  await refresh();
                  return;
                }
                setError('That recovery key does not open this data. Check it and try again.');
                setStep('key');
                setBusy(false);
              })
              .catch(() => {
                setError('The PIN could not be reset. Try again.');
                setBusy(false);
              });
          }}
        />
      </SecurityLayout>
    );
  }

  return (
    <SecurityLayout
      title="Reset your PIN"
      intro="Enter the recovery key you wrote down when you set up the app."
    >
      <RecoveryKeyInput
        value={key}
        error={error}
        onChange={(value) => {
          setKey(value);
          setError(undefined);
        }}
      />
      <div className="grid gap-2">
        <Button
          className="w-full"
          onClick={() => {
            const compact = key.replace(/[\s-]/g, '');
            if (compact.length !== 32) {
              setError('A recovery key has 32 characters.');
              return;
            }
            setStep('pin');
          }}
        >
          Continue
        </Button>
        <Button variant="secondary" className="w-full" onClick={onCancel}>
          Back to PIN
        </Button>
      </div>
    </SecurityLayout>
  );
}
