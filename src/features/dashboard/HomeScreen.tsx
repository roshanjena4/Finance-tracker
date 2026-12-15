import { ChevronRight, Clock, CreditCard, Repeat } from 'lucide-react';
import { lazy, Suspense } from 'react';
import { Link } from 'react-router';
import { useLoad } from '@/app/data/use-load';
import { AmountText } from '@/components/common/AmountText';
import { Badge } from '@/components/common/Badge';
import { ErrorState } from '@/components/common/ErrorState';
import { SectionHeader } from '@/components/common/SectionHeader';
import { SkeletonRows } from '@/components/common/SkeletonRows';
import { LedgerTally } from '@/components/finance/LedgerTally';
import { AddFab } from '@/components/layout/AddFab';
import { monthName, monthOf, monthRange } from '@/domain/budgets/budget';
import { formatINRInline } from '@/domain/money/money';
import type { Dashboard } from '@/services/report-service';
import { formatDate, todayLocal } from '@/utils/dates';

/** The chart library loads after the figures, so the dashboard's numbers appear first. */
const IncomeExpenseChart = lazy(async () => ({
  default: (await import('@/components/charts/IncomeExpenseChart')).IncomeExpenseChart,
}));

const rowLink =
  '-mx-2 grid min-h-[var(--row-1)] grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 rounded-inner px-2 py-2 hover:bg-paper-3 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus';

function FigureRow({
  to,
  label,
  detail,
  children,
}: {
  to: string;
  label: string;
  detail?: string;
  children: React.ReactNode;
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
      {data.status === 'loading' ? <SkeletonRows count={5} label="Loading your dashboard" /> : null}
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
                  <LedgerTally
                    assets={s.assets}
                    liabilities={s.liabilities}
                    netWorth={s.netWorth}
                    links={{
                      assets: '/reports/month',
                      liabilities: '/accounts?kind=credit_card',
                      netWorth: '/reports/net-worth',
                    }}
                  />
                  <OwedStrip d={d} />
                </div>

                <section aria-labelledby="home-month" className="grid gap-1">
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
                  <ul>
                    <FigureRow to={`/transactions?kind=income&from=${from}&to=${to}`} label="Income">
                      <AmountText value={d.month.income} kind="income" />
                    </FigureRow>
                    <FigureRow
                      to={`/transactions?kind=expense&from=${from}&to=${to}`}
                      label="Expenses"
                      detail="What you bore: your share, less refunds"
                    >
                      <AmountText value={d.month.expenses} kind="expense" />
                    </FigureRow>
                    <FigureRow
                      to="/reports/month"
                      label="Savings"
                      detail={
                        d.month.savingsPercent === null
                          ? 'No income yet this month'
                          : `${String(d.month.savingsPercent)}% of income`
                      }
                    >
                      <AmountText value={d.month.savings} />
                    </FigureRow>
                  </ul>
                </section>

                <section aria-labelledby="home-money" className="grid gap-1">
                  <SectionHeader title="Your money" id="home-money" />
                  <ul>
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
      <AddFab />
    </div>
  );
}
