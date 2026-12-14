import { useState } from 'react';
import { useSecurity } from '@/app/security/security-context';
import { Button } from '@/components/common/Button';
import { RecoveryKeyInput } from '@/components/security/RecoveryKeyInput';
import { SecurityLayout } from './SecurityLayout';

/** The phone no longer holds the key to the data (for example after a security reset). */
export function KeyLostScreen() {
  const { service, refresh } = useSecurity();
  const [key, setKey] = useState('');
  const [error, setError] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);

  return (
    <SecurityLayout
      title="Enter your recovery key"
      intro="Your data is still here, but this phone can no longer open it on its own. Your recovery key restores access; your PIN stays the same."
    >
      <RecoveryKeyInput
        value={key}
        error={error}
        onChange={(value) => {
          setKey(value);
          setError(undefined);
        }}
      />
      <Button
        className="w-full"
        loading={busy}
        loadingLabel="Checking"
        onClick={() => {
          setBusy(true);
          service
            .restoreKeyWithRecoveryKey(key)
            .then(async (result) => {
              if (result.ok) {
                await refresh();
                return;
              }
              setError(
                result.reason === 'invalid-format'
                  ? 'A recovery key has 32 characters.'
                  : result.reason === 'missing-escrow'
                    ? 'The recovery information on this phone is missing, so the key cannot be checked here.'
                    : 'That recovery key does not open this data. Check it and try again.',
              );
              setBusy(false);
            })
            .catch(() => {
              setError('Access could not be restored. Try again.');
              setBusy(false);
            });
        }}
      >
        Restore access
      </Button>
    </SecurityLayout>
  );
}
