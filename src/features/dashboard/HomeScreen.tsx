import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronRight,
  Clock,
  CreditCard,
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
import { TopSpendingList } from '@/components/finance/TopSpendingList';
import { TransactionRow } from '@/components/finance/TransactionRow';
import { AddFab } from '@/components/layout/AddFab';
import { monthName, monthOf, monthRange } from '@/domain/budgets/budget';
import { formatINRInline } from '@/domain/money/money';
import type { Dashboard } from '@/services/report-service';
import { cn } from '@/utils/cn';
import { formatDate, todayLocal } from '@/utils/dates';

/** The chart library loads after the figures, so the dashboard's numbers appear first. */
const IncomeExpenseChart = lazy(async () => ({
  default: (await import('@/components/charts/IncomeExpenseChart')).IncomeExpenseChart,
}));

const rowLink =
  '-mx-2 grid min-h-[var(--row-1)] grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 rounded-inner px-2 py-2 hover:bg-paper-3 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus';

const card = 'rounded-card bg-paper-2 shadow-raised';
const cardLink =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus transition-[background-color] duration-[var(--dur-short)]';
/** Sections settle in as the data arrives; never before it, and not at all with reduced motion. */
const riseIn = 'motion-safe:animate-[rise-in_var(--dur-long)_var(--ease-out)_both]';

function FigureRow({
  to,
  label,
  detail,
  children,
}: {
  to: string;
  label: string;
  detail?: string;
  children: ReactNode;
}) {
  return (
    <li>
      <Link to={to} className={rowLink}>
        <span className="min-w-0">
          <span className="block truncate">{label}</span>
          {detail ? <span className="block truncate text-sm text-muted">{detail}</span> : null}
        </span>
        {children}
        <ChevronRight className="size-4 text-muted" aria-hidden="true" />
      </Link>
    </li>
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

/** "Up 12% on last month", in words and an icon, never colour alone. Neutral: more spending is not an error. */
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
function StatCard({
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
      className={cn(
        card,
        cardLink,
        'grid flex-[1_1_9rem] content-start gap-2 p-4 hover:bg-paper-3',
        className,
      )}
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

/** Net worth first and largest, with what it is made of beside it (MASTER_REQUIREMENTS §14). */
function NetWorthCard({ d }: { d: Dashboard }) {
  const s = d.sheet;
  return (
    <section aria-labelledby="home-net-worth" className={cn(card, riseIn, 'grid gap-4 p-4')}>
      <Link
        to="/reports/net-worth"
        className={cn(cardLink, '-m-2 grid gap-1 rounded-inner p-2 hover:bg-paper-3')}
      >
        <span id="home-net-worth" className="flex items-center gap-2 text-sm font-medium text-ink-2">
          <Scale className="size-4" aria-hidden="true" />
          Net worth
        </span>
        <AnimatedAmount value={s.netWorth} size="hero" />
        <span className="text-sm text-muted">What you own minus what you owe, today</span>
      </Link>
      <div className="flex flex-wrap gap-3">
        <Link
          to="/reports/month"
          className={cn(cardLink, 'grid flex-[1_1_8rem] gap-1 rounded-inner bg-paper-3 p-3 hover:bg-rule')}
        >
          <span className="flex items-center gap-2 text-sm text-ink-2">
            <Landmark className="size-4 shrink-0 text-accent-text" aria-hidden="true" />
            Assets
          </span>
          <AnimatedAmount value={s.assets} />
        </Link>
        <Link
          to="/accounts?kind=credit_card"
          className={cn(cardLink, 'grid flex-[1_1_8rem] gap-1 rounded-inner bg-paper-3 p-3 hover:bg-rule')}
        >
          <span className="flex items-center gap-2 text-sm text-ink-2">
            <CreditCard className="size-4 shrink-0 text-owed-text" aria-hidden="true" />
            Liabilities
          </span>
          <AnimatedAmount value={s.liabilities} kind="owed" />
        </Link>
      </div>
    </section>
  );
}

function MonthCards({ d, from, to }: { d: Dashboard; from: string; to: string }) {
  const m = d.month;
  const savingsShare = m.savingsPercent === null ? null : Math.max(0, Math.min(100, m.savingsPercent));
  return (
    <div className="flex flex-wrap gap-3">
      <StatCard
        to={`/transactions?kind=income&from=${from}&to=${to}`}
        label="Income"
        icon={ArrowDownLeft}
        tone="--color-income"
        value={m.income}
        kind="income"
      >
        <ChangeLine percent={d.change.income} none="Nothing last month" />
      </StatCard>
      <StatCard
        to={`/transactions?kind=expense&from=${from}&to=${to}`}
        label="Expenses"
        icon={ArrowUpRight}
        tone="--color-ink-2"
        value={m.expenses}
        kind="expense"
      >
        <ChangeLine percent={d.change.expenses} none="Nothing last month" />
      </StatCard>
      <StatCard
        to="/reports/month"
        label="Savings"
        icon={Scale}
        tone="--color-accent-text"
        value={m.savings}
        kind="balance"
        className="flex-[1_1_100%]"
      >
        <span className="text-sm text-muted">
          {m.savingsPercent === null ? 'No income yet this month' : `${String(m.savingsPercent)}% of income`}
        </span>
        {savingsShare !== null && savingsShare > 0 ? (
          <span aria-hidden="true" className="h-2 overflow-hidden rounded-pill bg-paper-3">
            <span
              className="block h-full origin-left rounded-pill bg-accent motion-safe:animate-[grow-x_var(--dur-long)_var(--ease-out)_both]"
              style={{ transform: `scaleX(${String(savingsShare / 100)})` }}
            />
          </span>
        ) : null}
      </StatCard>
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="grid gap-6" aria-busy="true">
      <span className="sr-only" role="status">
        Loading your dashboard
      </span>
      <div aria-hidden="true" className={cn(card, 'grid gap-4 p-4')}>
        <span className="h-4 w-24 animate-pulse rounded-pill bg-paper-3" />
        <span className="h-10 w-48 animate-pulse rounded-inner bg-paper-3" />
        <span className="grid grid-cols-2 gap-3">
          <span className="h-16 animate-pulse rounded-inner bg-paper-3" />
          <span className="h-16 animate-pulse rounded-inner bg-paper-3" />
        </span>
      </div>
      <div aria-hidden="true" className="grid grid-cols-2 gap-3">
        <span className={cn(card, 'h-32 animate-pulse')} />
        <span className={cn(card, 'h-32 animate-pulse')} />
      </div>
      <div aria-hidden="true">
        <SkeletonRows count={3} />
      </div>
    </div>
  );
}

/** The single most pressing thing owed or waiting: an overdue or due card bill, else entries to review. */
function OwedStrip({ d }: { d: Dashboard }) {
  const bill = d.bills[0];
  if (bill) {
    return (
      <Link
        to={`/cards/${String(bill.cardId)}`}
        className="flex min-h-[var(--row-1)] items-center gap-3 rounded-card bg-owed-tint px-4 py-3 text-owed-text hover:brightness-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
      >
        <CreditCard className="size-5 shrink-0" aria-hidden="true" />
        <span className="min-w-0 flex-1">
          <span className="block font-medium">
            {bill.name}: {formatINRInline(bill.remaining)}{' '}
            {bill.overdue ? 'overdue' : `due ${formatDate(bill.dueDate)}`}
          </span>
          <span className="block text-sm">
            Minimum {formatINRInline(bill.minimumDue)}
            {bill.minimumIsEstimate ? ' (estimate)' : ''}
          </span>
        </span>
        <ChevronRight className="size-5 shrink-0" aria-hidden="true" />
      </Link>
    );
  }
  if (d.pendingCount > 0) {
    return (
      <Link
        to="/transactions/pending"
        className="flex min-h-[var(--row-1)] items-center gap-3 rounded-card bg-owed-tint px-4 py-3 text-owed-text hover:brightness-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
      >
        <Clock className="size-5 shrink-0" aria-hidden="true" />
        <span className="min-w-0 flex-1 font-medium">
          {d.pendingCount === 1
            ? '1 recurring entry to review'
            : `${String(d.pendingCount)} recurring entries to review`}
        </span>
        <ChevronRight className="size-5 shrink-0" aria-hidden="true" />
      </Link>
    );
  }
  return null;
}

/** The dashboard (MASTER_REQUIREMENTS §14). Every figure comes from ReportService. */
export function HomeScreen() {
  const today = todayLocal();
  const month = monthOf(today);
  const data = useLoad(
    async (s) => ({ dashboard: await s.reports.dashboard(today), trend: await s.reports.trend(month, 6) }),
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
            const s = d.sheet;
            return (
              <>
                <div className="grid gap-4">
                  <NetWorthCard d={d} />
                  <OwedStrip d={d} />
                </div>

                <section aria-labelledby="home-month" className={cn(riseIn, 'grid gap-3')}>
                  <SectionHeader
                    title={monthName(month)}
                    id="home-month"
                    action={
                      <Link
                        to="/reports/month"
                        className="rounded-pill px-3 py-2 text-sm font-semibold text-accent-text hover:bg-accent-tint focus-visible:outline-2 focus-visible:outline-focus"
                      >
                        Monthly report
                      </Link>
                    }
                  />
                  <MonthCards d={d} from={from} to={to} />
                </section>

                <section aria-labelledby="home-top" className={cn(riseIn, 'grid gap-2')}>
                  <SectionHeader
                    title="Top spending"
                    id="home-top"
                    action={
                      <Link
                        to="/reports/analytics"
                        className="rounded-pill px-3 py-2 text-sm font-semibold text-accent-text hover:bg-accent-tint focus-visible:outline-2 focus-visible:outline-focus"
                      >
                        Analytics
                      </Link>
                    }
                  />
                  {d.topSpending.length > 0 ? (
                    <div className={cn(card, 'px-4 py-2')}>
                      <p className="pt-1 text-sm text-muted">This month, share of your spending</p>
                      <TopSpendingList
                        items={d.topSpending}
                        linkFor={(c) =>
                          `/transactions?category=${String(c.categoryId)}&kind=expense&from=${from}&to=${to}`
                        }
                      />
                    </div>
                  ) : (
                    <p className={cn(card, 'p-4 text-sm text-muted')}>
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
                      <Link
                        to="/transactions"
                        className="rounded-pill px-3 py-2 text-sm font-semibold text-accent-text hover:bg-accent-tint focus-visible:outline-2 focus-visible:outline-focus"
                      >
                        View all
                      </Link>
                    }
                  />
                  {d.recent.length > 0 ? (
                    <ul className={cn(card, 'divide-y divide-rule px-4')}>
                      {d.recent.map((t) => (
                        <li key={t.id}>
                          <TransactionRow transaction={t} showDate />
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className={cn(card, 'p-4 text-sm text-muted')}>
                      No transactions yet. Tap Add to record your first one.
                    </p>
                  )}
                </section>

                <section aria-labelledby="home-money" className={cn(riseIn, 'grid gap-2')}>
                  <SectionHeader title="Your money" id="home-money" />
                  <ul className={cn(card, 'px-4 py-1')}>
                    <FigureRow to="/accounts?kind=bank" label="Bank accounts">
                      <AmountText value={s.bank} />
                    </FigureRow>
                    <FigureRow to="/accounts?kind=cash" label="Cash">
                      <AmountText value={s.cash} />
                    </FigureRow>
                    {d.hasCards ? (
                      <FigureRow
                        to="/accounts?kind=credit_card"
                        label="Credit cards owed"
                        detail={`${formatINRInline(d.availableCredit)} credit available`}
                      >
                        <AmountText value={s.cardsOwed} kind="owed" />
                      </FigureRow>
                    ) : null}
                    {s.loansOwed !== 0 ? (
                      <FigureRow to="/accounts?kind=loan" label="Loans you owe">
                        <AmountText value={s.loansOwed} kind="owed" />
                      </FigureRow>
                    ) : null}
                    <FigureRow to="/investments" label="Investments and assets">
                      <AmountText value={s.investmentsTotal} kind="investment" />
                    </FigureRow>
                  </ul>
                </section>

                {d.bills.length > 0 || d.recurring.length > 0 ? (
                  <section aria-labelledby="home-upcoming" className="grid gap-1">
                    <SectionHeader title="Coming up" id="home-upcoming" />
                    <ul className="divide-y divide-rule">
                      {d.bills.map((b) => (
                        <li key={`bill-${String(b.cardId)}`}>
                          <Link to={`/cards/${String(b.cardId)}`} className={rowLink}>
                            <span className="flex min-w-0 items-center gap-3">
                              <CreditCard className="size-5 shrink-0 text-muted" aria-hidden="true" />
                              <span className="min-w-0">
                                <span className="block truncate">{b.name} bill</span>
                                <span className="block truncate text-sm text-muted">
                                  Due {formatDate(b.dueDate)}
                                </span>
                              </span>
                            </span>
                            {b.overdue ? (
                              <Badge tone="error">Overdue</Badge>
                            ) : (
                              <AmountText value={b.remaining} kind="owed" />
                            )}
                            <ChevronRight className="size-4 text-muted" aria-hidden="true" />
                          </Link>
                        </li>
                      ))}
                      {d.recurring.slice(0, 5).map((r) => (
                        <li key={`rec-${String(r.ruleId)}-${r.date}`}>
                          <Link to={`/settings/recurring/${String(r.ruleId)}`} className={rowLink}>
                            <span className="flex min-w-0 items-center gap-3">
                              <Repeat className="size-5 shrink-0 text-muted" aria-hidden="true" />
                              <span className="min-w-0">
                                <span className="block truncate">{r.name}</span>
                                <span className="block truncate text-sm text-muted">
                                  {formatDate(r.date)}, waits for your review
                                </span>
                              </span>
                            </span>
                            <AmountText
                              value={r.amount}
                              kind={
                                r.type === 'income' ? 'income' : r.type === 'expense' ? 'expense' : 'transfer'
                              }
                            />
                            <ChevronRight className="size-4 text-muted" aria-hidden="true" />
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </section>
                ) : null}

                <Suspense fallback={<SkeletonRows count={2} label="Loading the chart" />}>
                  <IncomeExpenseChart data={data.data.trend} title="Last 6 months" />
                </Suspense>
              </>
            );
          })()
        : null}
      <AddFab label="Add transaction" to="/transactions/new" />
    </div>
  );
}
