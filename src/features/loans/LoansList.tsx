import { HandCoins } from 'lucide-react';
import { Link } from 'react-router';
import { useLoad } from '@/app/data/use-load';
import { AmountText } from '@/components/common/AmountText';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { SkeletonRows } from '@/components/common/SkeletonRows';
import { cardClass } from '@/components/common/Surface';
import { cn } from '@/utils/cn';
import { formatDate } from '@/utils/dates';

/** Wealth › Loans: money you borrowed (MASTER_REQUIREMENTS §7 Borrowing, §16 loans payable). */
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
      <EmptyState icon={<HandCoins />} title="No loans taken">
        <p>Tap + to record money you borrowed from a bank, a person or anyone else, then each repayment.</p>
      </EmptyState>
    );
  const total = active.reduce((s, l) => s + l.outstanding, 0);
  const row = (l: (typeof loans.data)[number]) => (
    <li key={l.id}>
      <Link
        to={`/loans/${String(l.id)}`}
        className={cn(
          cardClass,
          'grid min-h-[var(--row-2)] grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 hover:bg-paper-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
          l.status === 'closed' && 'opacity-70',
        )}
      >
        <span
          aria-hidden="true"
          className="grid size-10 place-items-center rounded-pill"
          style={{
            color: 'var(--color-owed-text)',
            background: 'color-mix(in oklab, var(--color-owed-text) 14%, var(--color-paper-2))',
          }}
        >
          <HandCoins className="size-5" />
        </span>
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
    <div className="grid gap-3">
      {active.length > 0 ? (
        <div className={cn(cardClass, 'grid gap-1 p-4')}>
          <span className="text-sm text-muted">Total you owe</span>
          <AmountText value={total} kind="owed" size="headline" />
        </div>
      ) : null}
      <ul className="grid gap-2">{active.map(row)}</ul>
      {closed.length > 0 ? (
        <details>
          <summary className="flex min-h-[var(--touch)] cursor-pointer items-center text-sm font-medium text-muted">
            Repaid ({closed.length})
          </summary>
          <ul className="grid gap-2">{closed.map(row)}</ul>
        </details>
      ) : null}
    </div>
  );
}
