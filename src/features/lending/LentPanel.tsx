import { HandCoins } from 'lucide-react';
import { Link } from 'react-router';
import { useLoad } from '@/app/data/use-load';
import { AmountText } from '@/components/common/AmountText';
import { Badge } from '@/components/common/Badge';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { SkeletonRows } from '@/components/common/SkeletonRows';
import { cardClass } from '@/components/common/Surface';
import { formatINRInline } from '@/domain/money/money';
import type { BorrowerSummary, LoanSummary } from '@/services/lending-service';
import { cn } from '@/utils/cn';
import { formatDate } from '@/utils/dates';
import { termsText } from './lending-format';

const linkClass =
  'hover:bg-paper-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus';

function initials(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() ?? '')
      .join('') || '?'
  );
}

/** One loan in a list: what is still to come back, its terms and due date. */
export function LoanRow({ loan }: { loan: LoanSummary }) {
  const inv = loan.investment;
  const closed = inv.status === 'closed';
  return (
    <li>
      <Link
        to={`/lent/${String(inv.id)}`}
        className={cn(
          'grid min-h-[var(--row-2)] grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-inner bg-paper-3/50 px-3 py-2',
          linkClass,
          closed && 'opacity-70',
        )}
      >
        <span className="min-w-0">
          <span className="block truncate font-medium">{inv.name}</span>
          <span className="block truncate text-sm text-muted">
            {closed
              ? `Repaid ${inv.closedOn ? formatDate(inv.closedOn) : ''}`
              : `${termsText(loan.terms)}${inv.expectedRepaymentDate ? `, due ${formatDate(inv.expectedRepaymentDate)}` : ''}`}
          </span>
        </span>
        <span className="grid justify-items-end gap-0.5">
          <AmountText value={loan.position.receivable} kind="owed" />
          {loan.overdue ? <Badge tone="error">Overdue</Badge> : null}
        </span>
      </Link>
    </li>
  );
}

function PersonCard({ person }: { person: BorrowerSummary }) {
  const total = person.receivable + person.shared;
  const settled = total === 0;
  const parts = [
    person.activeLoans > 0
      ? `${String(person.activeLoans)} ${person.activeLoans === 1 ? 'loan' : 'loans'}`
      : null,
    person.shared > 0 ? `${formatINRInline(person.shared)} shared` : null,
    person.interestDue > 0 ? `${formatINRInline(person.interestDue)} interest` : null,
  ].filter(Boolean);
  return (
    <li>
      <Link
        to={`/lent/people/${String(person.personId)}`}
        className={cn(
          cardClass,
          'grid min-h-[var(--row-2)] grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-4 py-3',
          linkClass,
          settled && 'opacity-70',
        )}
      >
        <span
          aria-hidden="true"
          className="grid size-10 place-items-center rounded-pill text-sm font-semibold"
          style={{
            color: 'var(--color-owed-text)',
            background: 'color-mix(in oklab, var(--color-owed-text) 14%, var(--color-paper-2))',
          }}
        >
          {initials(person.name)}
        </span>
        <span className="min-w-0">
          <span className="block truncate font-medium">{person.name}</span>
          <span className="block truncate text-sm text-muted">
            {settled ? 'All settled' : parts.join(', ') || (person.relationship ?? '')}
          </span>
        </span>
        <span className="grid justify-items-end gap-0.5">
          <AmountText value={total} kind="owed" />
          {person.overdue ? <Badge tone="error">Overdue</Badge> : null}
        </span>
      </Link>
    </li>
  );
}

/**
 * Wealth › Lent (owner's decision, December 2026; replaces "Owed to you"): everyone who owes you,
 * one card per person, from money you lent and from expenses you split.
 */
export function LentPanel() {
  const data = useLoad((s) => s.lending.overview(), []);
  if (data.status === 'loading') return <SkeletonRows count={3} label="Loading what you lent" />;
  if (data.status === 'error')
    return (
      <ErrorState title="This could not load" message="Your data is safe. Try again." onRetry={data.retry} />
    );
  const o = data.data;
  if (o.borrowers.length === 0)
    return (
      <EmptyState icon={<HandCoins />} title="Nothing lent yet">
        <p>
          Money you lend to people, with interest if any, and what they owe you from shared expenses, appears
          here. Use + to record a loan.
        </p>
      </EmptyState>
    );
  const owing = o.borrowers.filter((b) => b.receivable + b.shared > 0);
  const settled = o.borrowers.filter((b) => b.receivable + b.shared === 0);
  return (
    <div className="grid gap-3">
      <section aria-label="Total to come back" className={cn(cardClass, 'grid gap-3 p-4')}>
        <div className="grid gap-1">
          <span className="text-sm text-muted">Total to come back</span>
          <AmountText value={o.receivable + o.shared} kind="owed" size="headline" />
        </div>
        <dl className="grid grid-cols-3 gap-2 border-t border-rule pt-3 text-sm">
          <div className="grid gap-0.5">
            <dt className="text-muted">Principal</dt>
            <dd>
              <AmountText value={o.outstanding} />
            </dd>
          </div>
          <div className="grid gap-0.5">
            <dt className="text-muted">Interest due</dt>
            <dd>
              <AmountText value={o.interestDue} />
            </dd>
          </div>
          <div className="grid gap-0.5">
            <dt className="text-muted">Shared</dt>
            <dd>
              <AmountText value={o.shared} />
            </dd>
          </div>
        </dl>
        <p className="text-xs text-muted">
          {owing.length} {owing.length === 1 ? 'person owes' : 'people owe'} you.{' '}
          {o.interestReceived > 0 ? `${formatINRInline(o.interestReceived)} interest received so far. ` : ''}
          Interest due is an estimate until it is received.
        </p>
      </section>
      <ul className="grid gap-2">
        {owing.map((b) => (
          <PersonCard key={b.personId} person={b} />
        ))}
      </ul>
      {settled.length > 0 ? (
        <details>
          <summary className="flex min-h-[var(--touch)] cursor-pointer items-center text-sm font-medium text-muted">
            Settled ({settled.length})
          </summary>
          <ul className="grid gap-2">
            {settled.map((b) => (
              <PersonCard key={b.personId} person={b} />
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}
