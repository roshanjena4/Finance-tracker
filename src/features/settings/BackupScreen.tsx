import { ArchiveRestore, DatabaseBackup, FileUp, History, Undo2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { useFinance } from '@/app/data/finance-context';
import { useLoad } from '@/app/data/use-load';
import { Badge } from '@/components/common/Badge';
import { Banner } from '@/components/common/Banner';
import { Button } from '@/components/common/Button';
import { ErrorState } from '@/components/common/ErrorState';
import { BottomSheet, ConfirmDialog } from '@/components/common/Overlay';
import { SkeletonRows } from '@/components/common/SkeletonRows';
import { useSnackbar } from '@/components/common/snackbar-context';
import { Accordion, Card } from '@/components/common/Surface';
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

  // The latest successful backup, for the line at the top of the Backup card.
  const lastBackup =
    data.status === 'ready'
      ? data.data.history.find((h) => h.kind === 'backup' && h.status !== 'failed')
      : undefined;

  const message = (e: unknown, fallback: string) =>
    e instanceof Error && (e.name === 'BackupError' || e.name === 'BalanceError') ? e.message : fallback;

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
    <div className="grid gap-4 pb-8">
      {error ? (
        <Banner tone="error" live>
          {error}
        </Banner>
      ) : null}

      <Card title="Backup" labelledBy="bk-make">
        <p className="text-sm text-ink-2" aria-live="polite">
          {data.status === 'ready'
            ? lastBackup
              ? `Last backup: ${dayjsFormat(lastBackup.createdAt)}${lastBackup.transactionCount !== null ? ` · ${String(lastBackup.transactionCount)} ${lastBackup.transactionCount === 1 ? 'transaction' : 'transactions'}` : ''}`
              : 'No backup made on this phone yet'
            : ' '}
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
        <p className="text-sm text-muted">Encrypted file saved to the folder or Drive you choose.</p>
      </Card>

      <Card title="Restore" labelledBy="bk-restore">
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
          Choose backup file
        </Button>
        <p className="text-sm text-muted">A safety copy of your current data is kept first.</p>
        {step.kind === 'ready' || step.kind === 'confirm' ? (
          <div className="grid gap-3 rounded-inner bg-paper-3 p-4">
            <p className="font-medium">Backup from {dayjsFormat(step.summary.createdAt)}</p>
            <p className="text-sm text-ink-2">
              It holds {describe(step.summary)}. It was checked and is complete. Restoring replaces all data
              on this phone; your PIN and recovery key stay the same.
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
      </Card>

      {data.status === 'error' ? (
        <ErrorState
          title="History could not load"
          message="Your data is safe. Try again."
          onRetry={data.retry}
        />
      ) : null}
      {data.status === 'ready' && data.data.history.length > 0 ? (
        <Accordion
          icon={<History />}
          title="Backup history"
          summary={`${String(data.data.history.length)} ${data.data.history.length === 1 ? 'entry' : 'entries'}`}
        >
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
        </Accordion>
      ) : null}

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
