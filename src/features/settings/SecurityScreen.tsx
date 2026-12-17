import { ChevronRight, KeyRound, LockKeyhole, ShieldCheck, Timer } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { useSecurity } from '@/app/security/security-context';
import { Banner } from '@/components/common/Banner';
import { useSnackbar } from '@/components/common/snackbar-context';
import { Card, cardClass } from '@/components/common/Surface';
import { PickerField } from '@/components/forms/PickerField';
import { AUTO_LOCK_OPTIONS, autoLockLabel } from '@/domain/security/auto-lock';
import { cn } from '@/utils/cn';

const rowClass =
  'grid min-h-[var(--row-2)] grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-inner px-2 text-left transition-colors duration-[var(--dur-short)] hover:bg-paper-3 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus';

const LOCK_OPTIONS = AUTO_LOCK_OPTIONS.map((o) => ({ value: String(o.value), label: o.label }));

/** Settings › Security: the PIN and the auto-lock time, then what protects the data. */
export function SecurityScreen() {
  const { service } = useSecurity();
  const showSnackbar = useSnackbar();
  const [autoLock, setAutoLock] = useState(service.autoLockAfterMs);
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="grid gap-4 pb-8">
      {error ? (
        <Banner tone="error" live>
          {error}
        </Banner>
      ) : null}
      <section aria-label="Lock" className={cn(cardClass, 'grid gap-1 px-2 py-2')}>
        <Link to="/settings/security/change-pin" className={rowClass}>
          <span className="grid size-10 place-items-center rounded-pill bg-paper-3 text-ink-2">
            <KeyRound className="size-5" aria-hidden="true" />
          </span>
          <span className="min-w-0">
            <span className="block font-medium">Change PIN</span>
            <span className="block text-sm text-muted">Your current PIN is needed</span>
          </span>
          <ChevronRight className="size-5 text-muted" aria-hidden="true" />
        </Link>
        <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-3 border-t border-rule px-2 pt-3">
          <span className="mt-6 grid size-10 place-items-center rounded-pill bg-paper-3 text-ink-2">
            <Timer className="size-5" aria-hidden="true" />
          </span>
          <PickerField
            label="Auto-lock in the background"
            help="Closing the app always locks it straight away."
            searchable={false}
            options={LOCK_OPTIONS}
            value={String(autoLock)}
            onChange={(v) => {
              const ms = Number(v);
              setError(null);
              service
                .setAutoLockAfter(ms)
                .then(() => {
                  setAutoLock(ms);
                  showSnackbar({
                    text: `Locks ${ms === 0 ? 'as soon as you leave' : `after ${autoLockLabel(ms)}`}`,
                  });
                })
                .catch(() => {
                  setError('The auto-lock time could not be saved. Try again.');
                });
            }}
          />
        </div>
      </section>

      <Card title="Privacy & encryption" className="bg-paper-2/70 shadow-none ring-1 ring-rule">
        <ul className="grid gap-3 text-sm">
          <li className="grid grid-cols-[auto_minmax(0,1fr)] gap-3">
            <ShieldCheck className="size-5 text-income" aria-hidden="true" />
            <span className="text-ink-2">
              Your data and attachments are encrypted on this phone with AES-256 and never leave it unless you
              make a backup or an export.
            </span>
          </li>
          <li className="grid grid-cols-[auto_minmax(0,1fr)] gap-3">
            <LockKeyhole className="size-5 text-ink-2" aria-hidden="true" />
            <span className="text-ink-2">
              After 5 wrong PINs you wait before trying again. Your data is never deleted.
            </span>
          </li>
        </ul>
      </Card>
    </div>
  );
}
