import { useState } from 'react';
import { useSecurity } from '@/app/security/security-context';
import { Banner } from '@/components/common/Banner';
import { Button } from '@/components/common/Button';
import { RecoveryKeyPanel } from '@/components/security/RecoveryKeyPanel';
import { TextField } from '@/components/forms/TextField';
import { SecurityLayout } from './SecurityLayout';

/**
 * Shows the recovery key and does not continue until the person has written it down and typed
 * its last group back (MASTER_REQUIREMENTS §18: require the user to securely save it).
 * The key is never copied to the clipboard, where other apps could read it.
 */
export function RecoveryKeySaveScreen() {
  const { service, refresh, freshRecoveryKey, setFreshRecoveryKey } = useSecurity();
  const [saved, setSaved] = useState(false);
  const [check, setCheck] = useState('');
  const [checkError, setCheckError] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  if (!freshRecoveryKey) {
    return (
      <SecurityLayout
        title="Save a recovery key"
        intro="Setup stopped before your recovery key was saved, so it can no longer be shown. Create a new one now; it replaces the old one."
      >
        {failed ? (
          <Banner tone="error" live>
            A new key could not be created. Try again.
          </Banner>
        ) : null}
        <Button
          className="w-full"
          loading={busy}
          loadingLabel="Creating"
          onClick={() => {
            setBusy(true);
            setFailed(false);
            service
              .reissueRecoveryKey()
              .then(({ recoveryKeyGroups }) => {
                setFreshRecoveryKey(recoveryKeyGroups);
              })
              .catch(() => {
                setFailed(true);
              })
              .finally(() => {
                setBusy(false);
              });
          }}
        >
          Create a recovery key
        </Button>
      </SecurityLayout>
    );
  }

  const lastGroup = freshRecoveryKey.at(-1) ?? '';

  return (
    <SecurityLayout
      title="Write down your recovery key"
      intro="If you forget your PIN or change phones, this key is the only way back to your data. Keep it on paper, somewhere safe. Nobody, including us, can recover it for you."
    >
      <RecoveryKeyPanel groups={freshRecoveryKey} />
      <Banner tone="warn">
        Do not screenshot or share it. Anyone with this key and your phone can open your data.
      </Banner>
      <label className="flex min-h-[var(--touch)] items-center gap-3">
        <input
          type="checkbox"
          checked={saved}
          onChange={(event) => {
            setSaved(event.target.checked);
          }}
          className="size-5 accent-[var(--color-accent-text)]"
        />
        I have written down my recovery key
      </label>
      <TextField
        label="Type the last group, to check"
        required
        value={check}
        maxLength={4}
        autoCapitalize="characters"
        autoComplete="off"
        disabled={!saved}
        error={checkError}
        help="The four characters at the end of the key."
        onChange={(event) => {
          setCheck(event.target.value.toUpperCase());
          setCheckError(undefined);
        }}
      />
      {failed ? (
        <Banner tone="error" live>
          Could not save. Try again.
        </Banner>
      ) : null}
      <Button
        className="w-full"
        disabled={!saved}
        loading={busy}
        loadingLabel="Saving"
        onClick={() => {
          if (check.trim().toUpperCase() !== lastGroup) {
            setCheckError('That does not match the last group. Check what you wrote down.');
            return;
          }
          setBusy(true);
          setFailed(false);
          service
            .confirmRecoveryKeySaved()
            .then(async () => {
              setFreshRecoveryKey(null);
              await refresh();
            })
            .catch(() => {
              setFailed(true);
              setBusy(false);
            });
        }}
      >
        I have saved it
      </Button>
    </SecurityLayout>
  );
}
