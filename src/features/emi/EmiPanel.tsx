import { CalendarClock, CreditCard } from 'lucide-react';
import { Link } from 'react-router';
import { useLoad } from '@/app/data/use-load';
import { AmountText } from '@/components/common/AmountText';
import { Badge } from '@/components/common/Badge';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { SkeletonRows } from '@/components/common/SkeletonRows';
import { MeterBar, cardClass } from '@/components/common/Surface';
import { INSTALMENT_STATE_LABEL } from '@/domain/emi/schedule';
import { formatINRInline } from '@/domain/money/money';
import type { CardEmiSummary, EmiPlanView } from '@/services/emi-service';
import { cn } from '@/utils/cn';
import { formatDate } from '@/utils/dates';
import { EMI_TYPE_LABEL, STATE_TONE } from './emi-format';

const linkClass =
  'hover:bg-paper-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus';

function PlanCard({ v }: { v: EmiPlanView }) {
  const p = v.plan;
  const total = v.paidCount + v.remainingCount;
  const percent = total > 0 ? Math.round((v.paidCount * 100) / total) : 100;
  const next = v.next;
  return (
    <li>
      <Link to={`/emi/${String(p.id)}`} className={cn(cardClass, 'grid gap-2 px-4 py-3', linkClass)}>
        <span className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
          <span className="min-w-0">
            <span className="block truncate font-medium">{p.name}</span>
            <span className="block truncate text-sm text-muted">
              {EMI_TYPE_LABEL[p.emiType]}, from {v.sourceName}
            </span>
          </span>
          <span className="grid justify-items-end gap-0.5">
            {p.status === 'active' ? (
              <AmountText value={p.emi} kind="owed" />
            ) : (
              <Badge tone={p.status === 'completed' ? 'done' : 'neutral'}>
                {p.status === 'completed' ? 'Completed' : 'Closed early'}
              </Badge>
            )}
            {p.status === 'active' ? <span className="text-xs text-muted">a month</span> : null}
          </span>
        </span>
        <MeterBar percent={percent} tone="income" />
        <span className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="text-ink-2">
            {v.paidCount} of {total} paid, {v.remainingCount} left
            {v.outstanding > 0 ? `, ${formatINRInline(v.outstanding)} to pay` : ''}
          </span>
          {next && p.status === 'active' ? (
            <Badge tone={STATE_TONE[next.state]}>
              {next.state === 'upcoming'
                ? `Next ${formatDate(next.dueDate)}`
                : INSTALMENT_STATE_LABEL[next.state]}
            </Badge>
          ) : null}
        </span>
      </Link>
    </li>
  );
}

function CardPlanRow({ c }: { c: CardEmiSummary }) {
  return (
    <li>
      <Link
        to={`/cards/${String(c.cardId)}`}
        className={cn(
          cardClass,
          'grid min-h-[var(--row-2)] grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-4 py-3',
          linkClass,
        )}
      >
        <CreditCard className="size-5 text-muted" aria-hidden="true" />
        <span className="min-w-0">
          <span className="block truncate font-medium">{c.description}</span>
          <span className="block truncate text-sm text-muted">
            {c.cardName}, {c.billedCount} of {c.months} billed
            {c.nextStatementDate ? `, next on ${formatDate(c.nextStatementDate)}` : ''}
          </span>
        </span>
        <span className="grid justify-items-end gap-0.5">
          {c.nextAmount !== null ? <AmountText value={c.nextAmount} kind="owed" /> : null}
          <span className="text-xs text-muted">{formatINRInline(c.principalRemaining)} left</span>
        </span>
      </Link>
    </li>
  );
}

function Section({ title, plans }: { title: string; plans: EmiPlanView[] }) {
  if (plans.length === 0) return null;
  return (
    <section className="grid gap-2" aria-label={title}>
      <h2 className="text-md">{title}</h2>
      <ul className="grid gap-2">
        {plans.map((v) => (
          <PlanCard key={v.plan.id} v={v} />
        ))}
      </ul>
    </section>
  );
}

/**
 * Wealth › EMI (owner's request, December 2026): what is still to pay on EMI plans, what is due this
 * month, what is coming and what is overdue, then the plans. Card EMI plans stay with their card
 * and are listed here too.
 */
export function EmiPanel() {
  const data = useLoad((s) => s.emi.overview(), []);
  if (data.status === 'loading') return <SkeletonRows count={3} label="Loading EMI plans" />;
  if (data.status === 'error')
    return (
      <ErrorState title="This could not load" message="Your data is safe. Try again." onRetry={data.retry} />
    );
  const o = data.data;
  const none = o.active.length + o.completed.length + o.closedEarly.length + o.cardPlans.length === 0;
  if (none)
    return (
      <EmptyState icon={<CalendarClock />} title="No EMI plans yet">
        <p>
          Purchases on EMI from a bank loan or a merchant, with their instalments, reminders and payments,
          appear here. Use + to add one.
        </p>
      </EmptyState>
    );
  return (
    <div className="grid gap-4">
      <section aria-label="EMI summary" className={cn(cardClass, 'grid gap-3 p-4')}>
        <div className="grid gap-1">
          <span className="text-sm text-muted">Total still to pay</span>
          <AmountText value={o.outstanding} kind="owed" size="headline" />
        </div>
        <dl className="grid grid-cols-3 gap-2 border-t border-rule pt-3 text-sm">
          <div className="grid gap-0.5">
            <dt className="text-muted">This month</dt>
            <dd>
              <AmountText value={o.thisMonth} />
            </dd>
          </div>
          <div className="grid gap-0.5">
            <dt className="text-muted">Upcoming</dt>
            <dd>{o.upcoming.length}</dd>
          </div>
          <div className="grid gap-0.5">
            <dt className="text-muted">Overdue</dt>
            <dd className={o.overdue.length > 0 ? 'font-semibold text-error' : undefined}>
              {o.overdue.length}
            </dd>
          </div>
        </dl>
      </section>

      {o.overdue.length + o.upcoming.length > 0 ? (
        <section aria-label="Needs attention" className={cn(cardClass, 'grid gap-1 px-4 py-2')}>
          <ul className="divide-y divide-rule">
            {[...o.overdue, ...o.upcoming.slice(0, 5)].map(({ plan, instalment }) => (
              <li key={instalment.id}>
                <Link
                  to={`/emi/${String(plan.id)}`}
                  className={cn(
                    'grid min-h-[var(--row-2)] grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-2',
                    linkClass,
                  )}
                >
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{plan.name}</span>
                    <span className="block truncate text-sm text-muted">
                      EMI {instalment.number}, due {formatDate(instalment.dueDate)}
                    </span>
                  </span>
                  <span className="grid justify-items-end gap-0.5">
                    <AmountText value={instalment.amount} kind="owed" />
                    <Badge tone={STATE_TONE[instalment.state]}>
                      {INSTALMENT_STATE_LABEL[instalment.state]}
                    </Badge>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <Section title="Active plans" plans={o.active} />
      {o.cardPlans.length > 0 ? (
        <section className="grid gap-2" aria-label="On your credit cards">
          <h2 className="text-md">On your credit cards</h2>
          <p className="text-sm text-muted">
            Billed with each card statement; paying the card bill pays them. Their principal is already in the
            card’s balance.
          </p>
          <ul className="grid gap-2">
            {o.cardPlans.map((c) => (
              <CardPlanRow key={c.planId} c={c} />
            ))}
          </ul>
        </section>
      ) : null}
      <Section title="Completed" plans={o.completed} />
      <Section title="Closed early" plans={o.closedEarly} />
    </div>
  );
}
