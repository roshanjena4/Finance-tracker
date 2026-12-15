import { HandCoins, Plus } from 'lucide-react';
import { Link } from 'react-router';
import { useLoad } from '@/app/data/use-load';
import { AmountText } from '@/components/common/AmountText';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { SkeletonRows } from '@/components/common/SkeletonRows';
import { formatDate } from '@/utils/dates';

const linkButton =
  'inline-flex min-h-[var(--control-h-compact)] items-center gap-1 rounded-pill px-3 text-sm font-semibold text-accent-text hover:bg-accent-tint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus';

/** Money you borrowed (MASTER_REQUIREMENTS §7 Borrowing, §16 loans payable). */
export function LoansList() {
  const loans = useLoad((s) => s.loans.list(), []);
  if (loans.status === 'loading') return <SkeletonRows count={2} label="Loading loans" />;
  if (loans.status === 'error')
    return (
      <ErrorState
        title="Loans could not load"
        message="Your data is safe. Try again."
        onRetry={loans.retry}
      />
    );
  const active = loans.data.filter((l) => l.status === 'active');
  const closed = loans.data.filter((l) => l.status === 'closed');
  if (loans.data.length === 0)
    return (
      <EmptyState
        icon={<HandCoins />}
        title="No loans taken"
        action={
          <Link to="/loans/new" className={linkButton}>
            <Plus className="size-4" aria-hidden="true" />
            Add money you borrowed
          </Link>
        }
      >
        <p>
          Record money you borrowed from a bank, a person or anyone else, and each repayment and interest
          payment.
        </p>
      </EmptyState>
    );
  const total = active.reduce((s, l) => s + l.outstanding, 0);
  const row = (l: (typeof loans.data)[number]) => (
    <li key={l.id}>
      <Link
        to={`/loans/${String(l.id)}`}
        className="-mx-2 grid min-h-[var(--row-2)] grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-inner px-2 py-2 hover:bg-paper-3 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus"
      >
        <span className="min-w-0">
          <span className="block truncate font-medium">{l.lender}</span>
          <span className="block truncate text-sm text-muted">
            {l.status === 'closed'
              ? `Repaid on ${formatDate(l.closedOn ?? l.borrowedOn)}`
              : l.dueDate
                ? `Due ${formatDate(l.dueDate)}`
                : `Borrowed ${formatDate(l.borrowedOn)}`}
          </span>
        </span>
        <AmountText value={l.outstanding} kind="owed" />
      </Link>
    </li>
  );
  return (
    <>
      {active.length > 0 ? (
        <div className="flex items-baseline justify-between gap-4 border-b border-rule pb-3">
          <span className="text-sm text-muted">Total you owe</span>
          <AmountText value={total} kind="owed" size="headline" />
        </div>
      ) : null}
      <ul>{active.map(row)}</ul>
      <Link to="/loans/new" className={`${linkButton} justify-self-start`}>
        <Plus className="size-4" aria-hidden="true" />
        Add money you borrowed
      </Link>
      {closed.length > 0 ? (
        <details>
          <summary className="flex min-h-[var(--touch)] cursor-pointer items-center text-sm font-medium text-muted">
            Repaid ({closed.length})
          </summary>
          <ul>{closed.map(row)}</ul>
        </details>
      ) : null}
    </>
  );
}
