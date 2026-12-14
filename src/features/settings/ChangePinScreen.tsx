import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useSecurity } from '@/app/security/security-context';
import { Banner } from '@/components/common/Banner';
import { PinPad } from '@/components/security/PinPad';
import { NewPinSteps } from '@/features/security/NewPinSteps';
import { formatWait } from '@/features/security/use-countdown';

export function ChangePinScreen() {
  const { service } = useSecurity();
  const navigate = useNavigate();
  const [current, setCurrent] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  if (done) {
    return (
      <div className="grid gap-4 pt-4">
        <Banner tone="info" live>
          Your PIN has been changed. Use the new one next time you open the app.
        </Banner>
      </div>
    );
  }

  if (current === null) {
    return (
      <div className="grid gap-6 pt-4">
        <p className="text-center font-medium">Enter your current PIN</p>
        <div className="min-h-12">
          {message ? (
            <Banner tone="error" live>
              {message}
            </Banner>
          ) : null}
        </div>
        <PinPad
          label="Current PIN"
          onComplete={(pin) => {
            setMessage(null);
            setCurrent(pin);
          }}
        />
      </div>
    );
  }

  return (
    <div className="grid gap-6 pt-4">
      <NewPinSteps
        busy={busy}
        onChosen={(next) => {
          setBusy(true);
          service
            .changePin(current, next)
            .then((result) => {
              if (result.ok) {
                setDone(true);
                window.setTimeout(() => {
                  void navigate('/settings/security', { replace: true });
                }, 1500);
                return;
              }
              setCurrent(null);
              setBusy(false);
              if (result.reason === 'wrong-pin')
                setMessage('Your current PIN was not right. Nothing was changed.');
              else if (result.reason === 'locked-out')
                setMessage(`Too many attempts. Try again in ${formatWait(result.waitMs)}.`);
              else setMessage('The PIN could not be changed. Try again.');
            })
            .catch(() => {
              setCurrent(null);
              setBusy(false);
              setMessage('The PIN could not be changed. Try again.');
            });
        }}
      />
    </div>
  );
}
