import { useState } from 'react';
import { ErrorDetails } from '@/app/BootError';
import { describeError, showErrorDetails } from '@/app/error-details';
import { useSecurity } from '@/app/security/security-context';
import { Banner } from '@/components/common/Banner';
import { Button } from '@/components/common/Button';
import { Spinner } from '@/components/common/Spinner';
import { NewPinSteps } from './NewPinSteps';
import { SecurityLayout } from './SecurityLayout';

/** First run: explain, choose the PIN, then save the recovery key (RecoveryKeySaveScreen). */
export function SetupScreen() {
  const { service, refresh, setFreshRecoveryKey } = useSecurity();
  const [step, setStep] = useState<'intro' | 'pin'>('intro');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [failureDetails, setFailureDetails] = useState<string | null>(null);

  if (step === 'intro') {
    return (
      <SecurityLayout
        title="Your finances, on this phone only"
        intro="Everything you record stays on this phone, encrypted. A 6-digit PIN opens the app, and a recovery key lets you back in if you forget it."
      >
        <Button
          className="w-full"
          onClick={() => {
            setStep('pin');
          }}
        >
          Set up my PIN
        </Button>
      </SecurityLayout>
    );
  }

  return (
    <SecurityLayout title="Create your PIN" intro="You will enter it every time you open the app.">
      {failed ? (
        <Banner tone="error" live>
          Setup could not finish. Nothing was saved; try again.
        </Banner>
      ) : null}
      {failed && failureDetails ? <ErrorDetails details={failureDetails} /> : null}
      {busy ? (
        <p role="status" className="flex items-center justify-center gap-2 text-muted">
          <Spinner /> Encrypting your data…
        </p>
      ) : null}
      <NewPinSteps
        busy={busy}
        onChosen={(pin) => {
          setBusy(true);
          setFailed(false);
          service
            .setUp(pin)
            .then(async ({ recoveryKeyGroups }) => {
              setFreshRecoveryKey(recoveryKeyGroups);
              await refresh();
            })
            .catch((error: unknown) => {
              setFailureDetails(showErrorDetails ? describeError(error) : null);
              setFailed(true);
              setBusy(false);
            });
        }}
      />
    </SecurityLayout>
  );
}
