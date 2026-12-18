import { useState } from 'react';
import { useSecurity } from '@/app/security/security-context';
import { Banner } from '@/components/common/Banner';
import { Button } from '@/components/common/Button';
import { RecoveryKeyPanel } from '@/components/security/RecoveryKeyPanel';
import { TextField } from '@/components/forms/TextField';
import { SecurityLayout } from './SecurityLayout';

/**
 * Shows the recovery key and does not continue until the person has written it down and typed one
 * of its groups back (MASTER_REQUIREMENTS §18: require the user to securely save it). The group is
 * chosen at random for each key (owner's decision, December 2026), so the whole key has to be on
 * paper, not just its end. The key is never copied to the clipboard, where other apps could read it.
 */

/** A random group to ask for, 0-based. */
function randomGroup(count: number): number {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return (buf[0] ?? 0) % Math.max(1, count);
}
export function RecoveryKeySaveScreen() {
  const { service, refresh, freshRecoveryKey, setFreshRecoveryKey } = useSecurity();
  const [saved, setSaved] = useState(false);
  const [check, setCheck] = useState('');
  const [checkError, setCheckError] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  // One random group per key: chosen again when a new key is issued.
  const keyId = freshRecoveryKey?.join('') ?? '';
  const [ask, setAsk] = useState(() => ({ keyId, index: randomGroup(freshRecoveryKey?.length ?? 8) }));
  if (ask.keyId !== keyId) setAsk({ keyId, index: randomGroup(freshRecoveryKey?.length ?? 8) });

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

  const groupNumber = ask.index + 1;
  const expected = freshRecoveryKey[ask.index] ?? '';

  return (
    <SecurityLayout
      title="Write down your recovery key"
      intro="Your PIN is set. This is something different: a recovery key, made for you at random. If you forget your PIN or change phones, it is the only way back to your data. Write all 8 groups on paper and keep it safe; nobody, including us, can recover it for you."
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
        label={`Type group ${String(groupNumber)} of ${String(freshRecoveryKey.length)}, to check`}
        required
        value={check}
        maxLength={4}
        autoCapitalize="characters"
        autoComplete="off"
        disabled={!saved}
        error={checkError}
        help={`Look at what you wrote down: the 4 characters numbered ${String(groupNumber)}.`}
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
          if (check.trim().toUpperCase() !== expected) {
            setCheckError(`That does not match group ${String(groupNumber)}. Check what you wrote down.`);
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
