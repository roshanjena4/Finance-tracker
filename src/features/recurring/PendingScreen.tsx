import { Check, CircleCheck, Pencil, SkipForward } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { useFinance } from '@/app/data/finance-context';
import { useLoad } from '@/app/data/use-load';
import { AmountText } from '@/components/common/AmountText';
import { Banner } from '@/components/common/Banner';
import { Button } from '@/components/common/Button';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { ConfirmDialog } from '@/components/common/Overlay';
import { SkeletonRows } from '@/components/common/SkeletonRows';
import { useSnackbar } from '@/components/common/snackbar-context';
import { monthName, monthOf } from '@/domain/budgets/budget';
import type { PendingView } from '@/services/recurring-service';
import { formatINR } from '@/domain/money/money';
import { formatDate, todayLocal } from '@/utils/dates';
import { RECURRING_TYPE_LABEL } from './labels';

const actionLink =
  'inline-flex min-h-[var(--control-h-compact)] items-center gap-1 rounded-pill px-3 text-sm font-semibold text-accent-text hover:bg-accent-tint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus';

function amountKind(p: PendingView) {
  return p.rule.type === 'income' ? 'income' : p.rule.type === 'expense' ? 'expense' : 'transfer';
}

/** Recurring entries waiting for review (MASTER_REQUIREMENTS §13): confirm, edit and confirm, or skip. */
export function PendingScreen() {
  const { services, changed } = useFinance();
  const showSnackbar = useSnackbar();
  const pending = useLoad((s) => s.recurring.pendingList(), []);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [skipOlder, setSkipOlder] = useState(false);
  const [skipping, setSkipping] = useState(false);
  // Confirm and Skip run only after a second, explicit tap (owner's decision, December 2026).
  const [asking, setAsking] = useState<{ p: PendingView; kind: 'confirm' | 'skip' } | null>(null);
  const thisMonth = `${monthOf(todayLocal())}-01`;

  const act = async (p: PendingView, kind: 'confirm' | 'skip') => {
    setError(null);
    setBusyId(p.id);
    try {
      if (kind === 'confirm') await services.recurring.confirm(p.id);
      else await services.recurring.skip(p.id);
      changed();
      showSnackbar({ text: kind === 'confirm' ? `${p.rule.name} recorded` : `${p.rule.name} skipped` });
    } catch (e) {
      setError(
        e instanceof Error &&
          (e.name === 'RecurringError' || e.name === 'TransactionError' || e.name === 'BalanceError')
          ? `${p.rule.name}: ${e.message} Use Edit to fix it before confirming.`
          : 'It could not be saved. Try again.',
      );
    } finally {
      setBusyId(null);
    }
  };

  if (pending.status === 'loading') return <SkeletonRows count={3} label="Loading entries" />;
  if (pending.status === 'error')
    return (
      <ErrorState
        title="Entries could not load"
        message="Your data is safe. Try again."
        onRetry={pending.retry}
      />
    );
  const list = pending.data;
  const older = list.filter((p) => p.dueDate < thisMonth).length;

  return (
    <div className="grid gap-3 pb-8">
      <p className="text-sm text-muted">
        These are not transactions yet. Balances, totals and budgets change only when you confirm.
      </p>
      {error ? (
        <Banner tone="error" live>
          {error}
        </Banner>
      ) : null}
      {list.length === 0 ? (
        <EmptyState icon={<CircleCheck />} title="Nothing to review">
          <p>Entries appear here on their due dates from your recurring rules.</p>
        </EmptyState>
      ) : (
        <ul className="divide-y divide-rule">
          {list.map((p) => (
            <li key={p.id} className="grid gap-2 py-3">
              <div className="flex items-start justify-between gap-3">
                <span className="min-w-0">
                  <span className="block truncate font-medium">{p.rule.name}</span>
                  <span className="block truncate text-sm text-muted">
                    {RECURRING_TYPE_LABEL[p.rule.type]}, due {formatDate(p.dueDate)},{' '}
                    {p.rule.toAccountName
                      ? `${p.rule.accountName} to ${p.rule.toAccountName}`
                      : p.rule.accountName}
                  </span>
                </span>
                <AmountText value={p.rule.amount} kind={amountKind(p)} />
              </div>
              <div className="flex flex-wrap gap-1">
                <Button
                  size="compact"
                  variant="secondary"
                  icon={<Check className="size-4" aria-hidden="true" />}
                  loading={busyId === p.id}
                  loadingLabel="Saving"
                  disabled={busyId !== null}
                  onClick={() => {
                    setAsking({ p, kind: 'confirm' });
                  }}
                  aria-label={`Confirm ${p.rule.name} due ${formatDate(p.dueDate)}`}
                >
                  Confirm
                </Button>
                <Link
                  to={`/transactions/new?pending=${String(p.id)}`}
                  className={actionLink}
                  aria-label={`Edit and confirm ${p.rule.name} due ${formatDate(p.dueDate)}`}
                >
                  <Pencil className="size-4" aria-hidden="true" />
                  Edit
                </Link>
                <Button
                  size="compact"
                  variant="text"
                  icon={<SkipForward className="size-4" aria-hidden="true" />}
                  disabled={busyId !== null}
                  onClick={() => {
                    setAsking({ p, kind: 'skip' });
                  }}
                  aria-label={`Skip ${p.rule.name} due ${formatDate(p.dueDate)}`}
                >
                  Skip
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {older > 0 ? (
        <Button
          variant="secondary"
          onClick={() => {
            setSkipOlder(true);
          }}
          className="justify-self-start"
        >
          Skip all before {monthName(monthOf(todayLocal()))}
        </Button>
      ) : null}
      <ConfirmDialog
        open={asking !== null}
        title={
          asking
            ? asking.kind === 'confirm'
              ? `Confirm ${asking.p.rule.name}?`
              : `Skip ${asking.p.rule.name}?`
            : ''
        }
        confirmLabel={asking?.kind === 'skip' ? 'Skip entry' : 'Confirm entry'}
        destructive={asking?.kind === 'skip'}
        busy={busyId !== null}
        onCancel={() => {
          setAsking(null);
        }}
        onConfirm={() => {
          if (!asking || busyId !== null) return;
          void act(asking.p, asking.kind).finally(() => {
            setAsking(null);
          });
        }}
      >
        {asking
          ? asking.kind === 'confirm'
            ? `${formatINR(asking.p.rule.amount)} due ${formatDate(asking.p.dueDate)} will be recorded as it is and counted in your balances.`
            : `The entry due ${formatDate(asking.p.dueDate)} will not be recorded. Your balances do not change.`
          : null}
      </ConfirmDialog>
      <ConfirmDialog
        open={skipOlder}
        title={`Skip ${String(older)} older ${older === 1 ? 'entry' : 'entries'}?`}
        confirmLabel="Skip entries"
        busy={skipping}
        onCancel={() => {
          setSkipOlder(false);
        }}
        onConfirm={() => {
          setSkipping(true);
          services.recurring
            .skipBefore(thisMonth)
            .then((n) => {
              changed();
              showSnackbar({ text: `${String(n)} skipped` });
            })
            .catch(() => {
              setError('They could not be skipped. Try again.');
            })
            .finally(() => {
              setSkipping(false);
              setSkipOlder(false);
            });
        }}
      >
        Entries due before {monthName(monthOf(todayLocal()))} are marked skipped and never recorded. Entries
        this month stay.
      </ConfirmDialog>
    </div>
  );
}
