import {
  ArrowDownLeft,
  ArrowUpRight,
  CreditCard,
  Eye,
  EyeOff,
  Landmark,
  Minus,
  Repeat,
  Scale,
  TrendingDown,
  TrendingUp,
  type LucideIcon,
} from 'lucide-react';
import { lazy, Suspense, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useLoad } from '@/app/data/use-load';
import { AmountText, type AmountKind } from '@/components/common/AmountText';
import { AnimatedAmount } from '@/components/common/AnimatedAmount';
import { Badge } from '@/components/common/Badge';
import { ErrorState } from '@/components/common/ErrorState';
import { SectionHeader } from '@/components/common/SectionHeader';
import { SkeletonRows } from '@/components/common/SkeletonRows';
import { MeterBar, cardClass } from '@/components/common/Surface';
import { TopSpendingList } from '@/components/finance/TopSpendingList';
import { TransactionRow } from '@/components/finance/TransactionRow';
import { AddFab } from '@/components/layout/AddFab';
import { wealthPath } from '@/constants/navigation';
import { monthName, monthOf, monthRange } from '@/domain/budgets/budget';
import { useHiddenAmounts } from '@/hooks/use-hidden-amounts';
import type { Dashboard } from '@/services/report-service';
import type { PendingView } from '@/services/recurring-service';
import { cn } from '@/utils/cn';
import { formatDate, todayLocal } from '@/utils/dates';

/** The chart library loads after the figures, so the dashboard's numbers appear first. */
const IncomeExpenseChart = lazy(async () => ({
  default: (await import('@/components/charts/IncomeExpenseChart')).IncomeExpenseChart,
}));

const cardLink =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus transition-[background-color] duration-[var(--dur-short)]';
/** Sections settle in as the data arrives; never before it, and not at all with reduced motion. */
const riseIn = 'motion-safe:animate-[rise-in_var(--dur-long)_var(--ease-out)_backwards]';
const headerLink =
  'rounded-pill px-3 py-2 text-sm font-semibold text-accent-text hover:bg-accent-tint focus-visible:outline-2 focus-visible:outline-focus';
const actionPill =
  'inline-flex min-h-[var(--control-h-compact)] items-center rounded-pill bg-accent-tint px-4 text-sm font-semibold text-accent-text hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus';

/** Shown in place of an amount while the net worth card is hidden. */
function Masked({ size = 'row' }: { size?: 'row' | 'hero' }) {
  return (
    <span
      className={cn('num text-ink-2', size === 'hero' ? 'font-display text-xl' : 'text-base font-medium')}
    >
      <span aria-hidden="true">₹ ••••••</span>
      <span className="sr-only">Hidden</span>
    </span>
  );
}

/** A round icon on a tint of its own colour token. */
function IconChip({ icon: Icon, tone }: { icon: LucideIcon; tone: string }) {
  return (
    <span
      aria-hidden="true"
      className="grid size-9 shrink-0 place-items-center rounded-pill"
      style={{
        color: `var(${tone})`,
        background: `color-mix(in oklab, var(${tone}) 16%, var(--color-paper-2))`,
      }}
    >
      <Icon className="size-5" />
    </span>
  );
}

/** "Up 12% on last month", in words and an icon, never colour alone. */
function ChangeLine({ percent, none }: { percent: number | null; none: string }) {
  if (percent === null) return <span className="text-sm text-muted">{none}</span>;
  const Icon = percent > 0 ? TrendingUp : percent < 0 ? TrendingDown : Minus;
  const words =
    percent === 0
      ? 'Same as last month'
      : `${percent > 0 ? 'Up' : 'Down'} ${String(Math.abs(percent))}% on last month`;
  return (
    <span className="flex items-center gap-1 text-sm text-muted">
      <Icon className="size-4 shrink-0" aria-hidden="true" />
      <span className="min-w-0">{words}</span>
    </span>
  );
}

/** One figure in a card: an icon, a label, the amount and one line of context. */
function StatLink({
  to,
  label,
  icon,
  tone,
  value,
  kind,
  children,
  className,
}: {
  to: string;
  label: string;
  icon: LucideIcon;
  tone: string;
  value: number;
  kind: AmountKind;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <Link
      to={to}
      className={cn(cardClass, cardLink, 'grid content-start gap-2 p-4 hover:bg-paper-3', className)}
    >
      <span className="flex items-center gap-2">
        <IconChip icon={icon} tone={tone} />
        <span className="min-w-0 truncate text-sm font-medium text-ink-2">{label}</span>
      </span>
      <AnimatedAmount value={value} kind={kind} size="stat" />
      {children}
    </Link>
  );
}

/** 1. Net worth, with the eye that hides the figures (remembered until tapped again). */
function NetWorthCard({ d }: { d: Dashboard }) {
  const s = d.sheet;
  const [hidden, toggle] = useHiddenAmounts();
  return (
    <section aria-labelledby="home-net-worth" className={cn(cardClass, riseIn, 'grid gap-4 p-4')}>
      <div className="flex items-center gap-1">
        <h2 id="home-net-worth" className="flex items-center gap-2 text-sm font-medium text-ink-2">
          <Scale className="size-4" aria-hidden="true" />
          Net worth
        </h2>
        <button
          type="button"
          onClick={toggle}
          aria-pressed={hidden}
          aria-label={hidden ? 'Show amounts' : 'Hide amounts'}
          className="grid size-9 place-items-center rounded-pill text-ink-2 hover:bg-paper-3 focus-visible:outline-2 focus-visible:outline-focus"
        >
          {hidden ? (
            <EyeOff className="size-4" aria-hidden="true" />
          ) : (
            <Eye className="size-4" aria-hidden="true" />
          )}
        </button>
      </div>
      <Link
        to="/reports/net-worth"
        className={cn(cardLink, '-m-2 grid gap-1 rounded-inner p-2 hover:bg-paper-3')}
      >
        <span className="sr-only">Net worth</span>
        {hidden ? <Masked size="hero" /> : <AnimatedAmount value={s.netWorth} size="hero" />}
        <span className="text-sm text-muted">What you own minus what you owe, today</span>
      </Link>
      <div className="flex flex-wrap gap-3">
        <Link
          to={wealthPath('bank')}
          className={cn(cardLink, 'grid flex-[1_1_8rem] gap-1 rounded-inner bg-paper-3 p-3 hover:bg-rule')}
        >
          <span className="flex items-center gap-2 text-sm text-ink-2">
            <Landmark className="size-4 shrink-0 text-income" aria-hidden="true" />
            Assets
          </span>
          {hidden ? <Masked /> : <AnimatedAmount value={s.assets} />}
        </Link>
        <Link
          to={wealthPath('cards')}
          className={cn(cardLink, 'grid flex-[1_1_8rem] gap-1 rounded-inner bg-paper-3 p-3 hover:bg-rule')}
        >
          <span className="flex items-center gap-2 text-sm text-ink-2">
            <CreditCard className="size-4 shrink-0 text-error" aria-hidden="true" />
            Liabilities
          </span>
          {hidden ? <Masked /> : <AnimatedAmount value={s.liabilities} className="text-error" />}
        </Link>
      </div>
    </section>
  );
}

/** 2. Coming up, with the action for each: review an entry, pay a bill, see a schedule. */
function ComingUp({ d, pending }: { d: Dashboard; pending: PendingView[] }) {
  const futureRecurring = d.recurring.slice(0, 3);
  if (pending.length === 0 && d.bills.length === 0 && futureRecurring.length === 0) return null;
  const row = 'grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 py-3';
  return (
    <section aria-labelledby="home-upcoming" className={cn(riseIn, 'grid gap-2')}>
      <SectionHeader title="Coming up" id="home-upcoming" />
      <ul className={cn(cardClass, 'divide-y divide-rule px-4')}>
        {pending.map((p) => (
          <li key={`pending-${String(p.id)}`} className={row}>
            <IconChip icon={Repeat} tone="--color-owed-text" />
            <span className="min-w-0">
              <span className="block font-medium break-words">{p.rule.name}</span>
              <span className="block text-sm text-muted">{formatDate(p.dueDate)}, waits for your review</span>
            </span>
            <span className="grid justify-items-end gap-1">
              <AmountText value={p.rule.amount} />
              <Link to={`/transactions/new?pending=${String(p.id)}`} className={actionPill}>
                Review
              </Link>
            </span>
          </li>
        ))}
        {d.bills.map((b) => (
          <li key={`bill-${String(b.cardId)}`} className={row}>
            <IconChip icon={CreditCard} tone={b.overdue ? '--color-error' : '--color-owed-text'} />
            <span className="min-w-0">
              <span className="block font-medium break-words">{b.name} bill</span>
              <span className="block text-sm text-muted">
                {b.overdue ? <Badge tone="error">Overdue</Badge> : `Due ${formatDate(b.dueDate)}`}
              </span>
            </span>
            <span className="grid justify-items-end gap-1">
              <AmountText value={b.remaining} kind="owed" />
              <Link to={`/cards/${String(b.cardId)}`} className={actionPill}>
                Pay
              </Link>
            </span>
          </li>
        ))}
        {futureRecurring.map((r) => (
          <li key={`rec-${String(r.ruleId)}-${r.date}`} className={row}>
            <IconChip icon={Repeat} tone="--color-ink-2" />
            <span className="min-w-0">
              <span className="block font-medium break-words">{r.name}</span>
              <span className="block text-sm text-muted">
                {formatDate(r.date)}, will wait for your review
              </span>
            </span>
            <span className="grid justify-items-end gap-1">
              <AmountText
                value={r.amount}
                kind={r.type === 'income' ? 'income' : r.type === 'expense' ? 'expense' : 'transfer'}
              />
              <Link to={`/settings/recurring/${String(r.ruleId)}`} className={actionPill}>
                View
              </Link>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function DashboardSkeleton() {
  return (
    <div className="grid gap-6" aria-busy="true">
      <span className="sr-only" role="status">
        Loading your dashboard
      </span>
      <div aria-hidden="true" className={cn(cardClass, 'grid gap-4 p-4')}>
        <span className="h-4 w-24 animate-pulse rounded-pill bg-paper-3" />
        <span className="h-10 w-48 animate-pulse rounded-inner bg-paper-3" />
        <span className="grid grid-cols-2 gap-3">
          <span className="h-16 animate-pulse rounded-inner bg-paper-3" />
          <span className="h-16 animate-pulse rounded-inner bg-paper-3" />
        </span>
      </div>
      <div aria-hidden="true">
        <SkeletonRows count={3} />
      </div>
    </div>
  );
}

/**
 * Home (MASTER_REQUIREMENTS §14), five sections (owner's brief, December 2026): net worth, what is
 * coming up and needs action, this month, top spending and recent transactions, the last six
 * months. Every figure comes from ReportService.
 */
export function HomeScreen() {
  const today = todayLocal();
  const month = monthOf(today);
  const data = useLoad(
    async (s) => ({
      dashboard: await s.reports.dashboard(today),
      trend: await s.reports.trend(month, 6),
      pending: await s.recurring.pendingList(),
    }),
    [today, month],
  );
  const { from, to } = monthRange(month);

  return (
    <div className="grid gap-8 pb-24">
      {data.status === 'loading' ? <DashboardSkeleton /> : null}
      {data.status === 'error' ? (
        <ErrorState
          title="The dashboard could not load"
          message="Your data is safe. Try again."
          onRetry={data.retry}
        />
      ) : null}
      {data.status === 'ready'
        ? (() => {
            const d = data.data.dashboard;
            const m = d.month;
            const savingsShare =
              m.savingsPercent === null ? null : Math.max(0, Math.min(100, m.savingsPercent));
            return (
              <>
                <NetWorthCard d={d} />
                <ComingUp d={d} pending={data.data.pending} />

                <section aria-labelledby="home-month" className={cn(riseIn, 'grid gap-3')}>
                  <SectionHeader
                    title={monthName(month)}
                    id="home-month"
                    action={
                      <Link to="/reports/month" className={headerLink}>
                        Monthly report
                      </Link>
                    }
                  />
                  <div className="flex flex-wrap gap-3">
                    <StatLink
                      to={`/transactions?kind=income&from=${from}&to=${to}`}
                      label="Income"
                      icon={ArrowDownLeft}
                      tone="--color-income"
                      value={m.income}
                      kind="income"
                      className="flex-[1_1_9rem]"
                    >
                      <ChangeLine percent={d.change.income} none="Nothing last month" />
                    </StatLink>
                    <StatLink
                      to={`/transactions?kind=expense&from=${from}&to=${to}`}
                      label="Expenses"
                      icon={ArrowUpRight}
                      tone="--color-error"
                      value={m.expenses}
                      kind="expense"
                      className="flex-[1_1_9rem]"
                    >
                      <ChangeLine percent={d.change.expenses} none="Nothing last month" />
                    </StatLink>
                    <StatLink
                      to="/reports/month"
                      label="Savings"
                      icon={Scale}
                      tone={m.savings >= 0 ? '--color-income' : '--color-error'}
                      value={m.savings}
                      kind="balance"
                      className="flex-[1_1_100%]"
                    >
                      <span className="text-sm text-muted">
                        {m.savingsPercent === null
                          ? 'No income yet this month'
                          : `${String(m.savingsPercent)}% of income`}
                      </span>
                      {savingsShare !== null && savingsShare > 0 ? (
                        <MeterBar percent={savingsShare} tone="income" />
                      ) : null}
                    </StatLink>
                  </div>
                </section>

                <section aria-labelledby="home-top" className={cn(riseIn, 'grid gap-2')}>
                  <SectionHeader
                    title="Top spending"
                    id="home-top"
                    action={
                      <Link to="/reports/analytics" className={headerLink}>
                        Analytics
                      </Link>
                    }
                  />
                  {d.topSpending.length > 0 ? (
                    <div className={cn(cardClass, 'px-4 py-2')}>
                      <TopSpendingList
                        items={d.topSpending}
                        linkFor={(c) =>
                          `/transactions?category=${String(c.categoryId)}&kind=expense&from=${from}&to=${to}`
                        }
                      />
                    </div>
                  ) : (
                    <p className={cn(cardClass, 'p-4 text-sm text-muted')}>
                      No spending recorded this month yet. Your top categories appear here once you add
                      expenses.
                    </p>
                  )}
                </section>

                <section aria-labelledby="home-recent" className={cn(riseIn, 'grid gap-2')}>
                  <SectionHeader
                    title="Recent transactions"
                    id="home-recent"
                    action={
                      <Link to="/transactions" className={headerLink}>
                        View all
                      </Link>
                    }
                  />
                  {d.recent.length > 0 ? (
                    <ul className={cn(cardClass, 'divide-y divide-rule px-4')}>
                      {d.recent.map((t) => (
                        <li key={t.id}>
                          <TransactionRow transaction={t} showDate />
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className={cn(cardClass, 'p-4 text-sm text-muted')}>
                      No transactions yet. Tap + to record your first one.
                    </p>
                  )}
                </section>

                <Suspense fallback={<SkeletonRows count={2} label="Loading the chart" />}>
                  <IncomeExpenseChart data={data.data.trend} title="Last 6 months" />
                </Suspense>
              </>
            );
          })()
        : null}
      <AddFab label="Add a transaction" to="/transactions/new" />
    </div>
  );
}
