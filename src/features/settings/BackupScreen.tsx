import { ArchiveRestore, DatabaseBackup, FileUp, History, Undo2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { useFinance } from '@/app/data/finance-context';
import { useLoad } from '@/app/data/use-load';
import { Badge } from '@/components/common/Badge';
import { Banner } from '@/components/common/Banner';
import { Button } from '@/components/common/Button';
import { ErrorState } from '@/components/common/ErrorState';
import { BottomSheet, ConfirmDialog } from '@/components/common/Overlay';
import { SectionHeader } from '@/components/common/SectionHeader';
import { SkeletonRows } from '@/components/common/SkeletonRows';
import { useSnackbar } from '@/components/common/snackbar-context';
import { RecoveryKeyInput } from '@/components/security/RecoveryKeyInput';
import type { BackupHistoryRecord, BackupSummary } from '@/services/backup-service';
import { dayjsFormat } from './backup-format';

const MAX_BACKUP_BYTES = 512 * 1024 * 1024;

const KIND_LABEL: Record<BackupHistoryRecord['kind'], string> = {
  backup: 'Backup made',
  restore: 'Restored from a backup',
  safety_copy: 'Safety copy kept',
  undo_restore: 'Restore undone',
};

function describe(s: BackupSummary): string {
  const n = (count: number, one: string, many: string) => `${String(count)} ${count === 1 ? one : many}`;
  return `${n(s.transactions, 'transaction', 'transactions')}, ${n(s.accounts, 'account', 'accounts')}, ${n(s.attachments, 'attachment', 'attachments')}`;
}

type Step =
  | { kind: 'idle' }
  | { kind: 'needs-key'; file: Uint8Array; key: string; error?: string | undefined }
  | { kind: 'ready'; file: Uint8Array; key?: string | undefined; summary: BackupSummary }
  | { kind: 'confirm'; file: Uint8Array; key?: string | undefined; summary: BackupSummary }
  | { kind: 'restoring' };

/** Settings › Backup & restore (MASTER_REQUIREMENTS §19). */
export function BackupScreen() {
  const { services, changed } = useFinance();
  const showSnackbar = useSnackbar();
  const input = useRef<HTMLInputElement>(null);
  const data = useLoad(
    async (s) => ({ history: await s.backups.historyList(), safety: await s.backups.hasSafetyCopy() }),
    [],
  );
  const [making, setMaking] = useState(false);
  const [step, setStep] = useState<Step>({ kind: 'idle' });
  const [error, setError] = useState<string | null>(null);
  const [undoing, setUndoing] = useState(false);
  const [confirmUndo, setConfirmUndo] = useState(false);

  const message = (e: unknown, fallback: string) =>
    e instanceof Error && e.name === 'BackupError' ? e.message : fallback;

  const makeBackup = async () => {
    setError(null);
    setMaking(true);
    try {
      const made = await services.backups.create();
      // Android's own "Save as" screen: the person picks the folder (Downloads, internal storage,
      // Google Drive…) and can rename the file; the system never overwrites a file silently.
      const result = await services.exports.saveAs(made.name, 'application/octet-stream', made.data);
      if (result.saved) {
        await services.backups.recordBackup(made);
        changed();
        showSnackbar({
          text: `Backup saved to ${result.location} as ${result.name} (${describe(made.summary)})`,
        });
      } else {
        showSnackbar({ text: 'Backup not saved. Nothing was written.' });
      }
    } catch (e) {
      setError(message(e, 'The backup could not be made. Your data is unchanged.'));
    } finally {
      setMaking(false);
    }
  };

  const inspect = async (file: Uint8Array, key?: string) => {
    setError(null);
    try {
      const summary = await services.backups.inspect(file, key);
      setStep({ kind: 'ready', file, key, summary });
    } catch (e) {
      const reason = e instanceof Error && 'reason' in e ? String((e as { reason: unknown }).reason) : '';
      if (reason === 'needs-recovery-key') setStep({ kind: 'needs-key', file, key: '' });
      else if (reason === 'wrong-recovery-key')
        setStep({
          kind: 'needs-key',
          file,
          key: key ?? '',
          error: message(e, 'That key does not open this backup.'),
        });
      else {
        setStep({ kind: 'idle' });
        setError(message(e, 'This file could not be read as a backup.'));
      }
    }
  };

  const restore = async (file: Uint8Array, key: string | undefined, summary: BackupSummary) => {
    setStep({ kind: 'restoring' });
    try {
      await services.backups.restore(file, key);
      changed();
      showSnackbar({ text: `Restored the backup from ${dayjsFormat(summary.createdAt)}` });
      setStep({ kind: 'idle' });
    } catch (e) {
      setStep({ kind: 'idle' });
      setError(message(e, 'Nothing was changed: the backup could not be restored.'));
    }
  };

  return (
    <div className="grid gap-8 pb-8">
      {error ? (
        <Banner tone="error" live>
          {error}
        </Banner>
      ) : null}

      <section aria-labelledby="bk-make" className="grid gap-3">
        <SectionHeader title="Make a backup" id="bk-make" />
        <p className="text-sm text-ink-2">
          Everything goes into one encrypted file: accounts, transactions, cards, investments, budgets,
          recurring rules, reminders, settings and attachments. Android's Save screen opens so you can pick
          where it goes: Downloads, a folder on the phone, Google Drive or a USB drive. On this phone it
          restores straight away; on a new phone it needs your recovery key.
        </p>
        <Button
          icon={<DatabaseBackup className="size-4" aria-hidden="true" />}
          loading={making}
          loadingLabel="Making the backup"
          className="justify-self-start"
          onClick={() => void makeBackup()}
        >
          Make a backup
        </Button>
      </section>

      <section aria-labelledby="bk-restore" className="grid gap-3">
        <SectionHeader title="Restore from a backup" id="bk-restore" />
        <p className="text-sm text-ink-2">
          Restoring replaces all data on this phone with the backup’s. A safety copy of your current data is
          kept first, so you can undo it. Your PIN and recovery key stay the same.
        </p>
        <input
          ref={input}
          type="file"
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          accept=".pfmbackup,application/octet-stream"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (!file) return;
            if (file.size > MAX_BACKUP_BYTES) {
              setError('This file is too large to be a backup from this app.');
              return;
            }
            void file.arrayBuffer().then((buffer) => inspect(new Uint8Array(buffer)));
          }}
        />
        <Button
          variant="secondary"
          icon={<FileUp className="size-4" aria-hidden="true" />}
          className="justify-self-start"
          disabled={step.kind === 'restoring'}
          onClick={() => input.current?.click()}
        >
          Choose a backup file
        </Button>
        {step.kind === 'ready' || step.kind === 'confirm' ? (
          <div className="grid gap-3 rounded-card bg-paper-2 p-4 ring-1 ring-rule">
            <p className="font-medium">Backup from {dayjsFormat(step.summary.createdAt)}</p>
            <p className="text-sm text-ink-2">
              It holds {describe(step.summary)}. It was checked and is complete.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="danger"
                icon={<ArchiveRestore className="size-4" aria-hidden="true" />}
                onClick={() => {
                  setStep({ ...step, kind: 'confirm' });
                }}
              >
                Restore this backup
              </Button>
              <Button
                variant="text"
                onClick={() => {
                  setStep({ kind: 'idle' });
                }}
              >
                Cancel
              </Button>
            </div>
          </div>
        ) : null}
        {step.kind === 'restoring' ? <SkeletonRows count={2} label="Restoring" /> : null}
        {data.status === 'ready' && data.data.safety ? (
          <Button
            variant="text"
            icon={<Undo2 className="size-4" aria-hidden="true" />}
            className="justify-self-start"
            onClick={() => {
              setConfirmUndo(true);
            }}
          >
            Undo the last restore
          </Button>
        ) : null}
      </section>

      <section aria-labelledby="bk-history" className="grid gap-1">
        <SectionHeader title="History" id="bk-history" />
        {data.status === 'loading' ? <SkeletonRows count={2} label="Loading history" /> : null}
        {data.status === 'error' ? (
          <ErrorState
            title="History could not load"
            message="Your data is safe. Try again."
            onRetry={data.retry}
          />
        ) : null}
        {data.status === 'ready' && data.data.history.length === 0 ? (
          <p className="flex items-center gap-2 text-sm text-muted">
            <History className="size-4" aria-hidden="true" />
            No backups made on this phone yet.
          </p>
        ) : null}
        {data.status === 'ready' ? (
          <ul className="divide-y divide-rule">
            {data.data.history.map((h) => (
              <li key={h.id} className="flex min-h-[var(--row-2)] items-center justify-between gap-3 py-2">
                <span className="min-w-0">
                  <span className="block">{KIND_LABEL[h.kind]}</span>
                  <span className="block truncate text-sm text-muted">
                    {dayjsFormat(h.createdAt)}
                    {h.transactionCount !== null ? `, ${String(h.transactionCount)} transactions` : ''}
                    {h.status === 'failed' && h.detail ? `. ${h.detail}` : ''}
                  </span>
                </span>
                {h.status === 'failed' ? <Badge tone="error">Failed</Badge> : <Badge tone="done">Done</Badge>}
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      <BottomSheet
        open={step.kind === 'needs-key'}
        title="Enter the recovery key"
        onClose={() => {
          setStep({ kind: 'idle' });
        }}
      >
        {step.kind === 'needs-key' ? (
          <div className="grid gap-3">
            <p className="text-sm text-ink-2">
              This backup was made on another phone or an earlier install. Enter the recovery key that was in
              use when it was made.
            </p>
            <RecoveryKeyInput
              value={step.key}
              error={step.error}
              onChange={(key) => {
                setStep({ ...step, key, error: undefined });
              }}
            />
            <Button onClick={() => void inspect(step.file, step.key)}>Open the backup</Button>
          </div>
        ) : null}
      </BottomSheet>

      <ConfirmDialog
        open={step.kind === 'confirm'}
        title="Replace all data on this phone?"
        confirmLabel="Replace my data"
        destructive
        onCancel={() => {
          if (step.kind === 'confirm') setStep({ ...step, kind: 'ready' });
        }}
        onConfirm={() => {
          if (step.kind === 'confirm') void restore(step.file, step.key, step.summary);
        }}
      >
        {step.kind === 'confirm'
          ? `Everything now on this phone is replaced by the backup from ${dayjsFormat(step.summary.createdAt)} (${describe(step.summary)}). A safety copy of the current data is kept so you can undo this.`
          : ''}
      </ConfirmDialog>

      <ConfirmDialog
        open={confirmUndo}
        title="Undo the last restore?"
        confirmLabel="Undo restore"
        destructive
        busy={undoing}
        onCancel={() => {
          setConfirmUndo(false);
        }}
        onConfirm={() => {
          setUndoing(true);
          services.backups
            .undoLastRestore()
            .then(() => {
              changed();
              showSnackbar({ text: 'Your data is back as it was before the restore' });
            })
            .catch((e: unknown) => {
              setError(message(e, 'The restore could not be undone. Your data is unchanged.'));
            })
            .finally(() => {
              setUndoing(false);
              setConfirmUndo(false);
            });
        }}
      >
        Your data goes back to how it was just before the last restore. Anything recorded since then is
        replaced.
      </ConfirmDialog>
    </div>
  );
}
