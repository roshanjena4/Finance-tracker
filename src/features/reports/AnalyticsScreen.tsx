import dayjs from 'dayjs';
import { CalendarDays, PiggyBank, Plus, TrendingDown, TrendingUp } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useLoad } from '@/app/data/use-load';
import { Badge } from '@/components/common/Badge';
import { ErrorState } from '@/components/common/ErrorState';
import { SegmentedControl } from '@/components/common/SegmentedControl';
import { SkeletonRows } from '@/components/common/SkeletonRows';
import { Card, StatCard, StatGrid, cardClass } from '@/components/common/Surface';
import { BreakdownBars, type BreakdownRow } from '@/components/charts/BreakdownBars';
import { IncomeExpenseChart } from '@/components/charts/IncomeExpenseChart';
import { BudgetMeter } from '@/components/finance/BudgetMeter';
import { CategoryGlyph } from '@/components/finance/CategoryGlyph';
import { monthName, monthOf } from '@/domain/budgets/budget';
import type { AnalyticsRange, Breakdown } from '@/services/report-service';
import { cn } from '@/utils/cn';
import { todayLocal } from '@/utils/dates';
import { StatAmount } from './report-ui';

const RANGES = [
  { value: '1', label: '1M' },
  { value: '3', label: '3M' },
  { value: '6', label: '6M' },
  { value: '12', label: '1Y' },
] as const;
type RangeValue = (typeof RANGES)[number]['value'];

const BY = [
  { value: 'category', label: 'Category' },
  { value: 'account', label: 'Account' },
  { value: 'method', label: 'Method' },
] as const;
type By = (typeof BY)[number]['value'];

/** "1 Jul – 17 Dec 2026", or with both years when the range crosses one. */
function rangeText(from: string, to: string): string {
  const a = dayjs(from);
  const b = dayjs(to);
  return a.year() === b.year()
    ? `${a.format('D MMM')} – ${b.format('D MMM YYYY')}`
    : `${a.format('D MMM YYYY')} – ${b.format('D MMM YYYY')}`;
}

function breakdownRows(b: Breakdown, by: By): BreakdownRow[] {
  if (by === 'category')
    return b.expenseCategories.map((c) => ({
      key: String(c.categoryId),
      label: c.name,
      icon: <CategoryGlyph icon={c.icon} color={c.color} />,
      amount: c.amount,
      share: c.share,
    }));
  const list = by === 'account' ? b.byAccount : b.byMethod;
  return list.map((n) => ({ key: String(n.id), label: n.name, amount: n.amount, share: n.share }));
}

/** Expense analytics (MASTER_REQUIREMENTS §15). */
export function AnalyticsScreen() {
  const [params, setParams] = useSearchParams();
  const today = todayLocal();
  const month = monthOf(today);
  const rangeValue: RangeValue = RANGES.find((r) => r.value === params.get('range'))?.value ?? '6';
  const range = Number(rangeValue) as AnalyticsRange;
  const [by, setBy] = useState<By>('category');
  const data = useLoad((s) => s.reports.analytics(range, today), [range, today]);

  return (
    <div className="grid gap-4 pb-8">
      <SegmentedControl
        label="Period"
        options={RANGES}
        value={rangeValue}
        onChange={(v) => {
          setParams({ range: v }, { replace: true });
        }}
      />
      {data.status === 'loading' ? <SkeletonRows count={6} label="Loading analytics" /> : null}
      {data.status === 'error' ? (
        <ErrorState
          title="Analytics could not load"
          message="Your data is safe. Try again."
          onRetry={data.retry}
        />
      ) : null}
      {data.status === 'ready'
        ? (() => {
            const a = data.data;
            const s = a.summary;
            const rows = breakdownRows(a.breakdown, by);
            const budgetLines = [...(a.budgets.overall ? [a.budgets.overall] : []), ...a.budgets.categories];
            return (
              <>
                <section aria-labelledby="an-io" className="grid gap-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <h2 id="an-io" className="text-md">
                      Income vs. expenses
                    </h2>
                    <span className="text-sm text-muted">{rangeText(a.from, a.to)}</span>
                  </div>
                  <StatGrid label="Totals for the period">
                    <StatCard
                      icon={<TrendingUp />}
                      label="Total income"
                      tone="income"
                      footer={<Badge tone="income">Total</Badge>}
                    >
                      <StatAmount value={s.income} kind="income" />
                    </StatCard>
                    <StatCard
                      icon={<TrendingDown />}
                      label="Total expenses"
                      tone="expense"
                      footer={<Badge tone="error">Total spent</Badge>}
                    >
                      <StatAmount value={s.expenses} kind="expense" />
                    </StatCard>
                    <StatCard
                      icon={<PiggyBank />}
                      label="Net savings"
                      tone={s.savings >= 0 ? 'income' : 'expense'}
                      footer={
                        s.savingsPercent === null ? (
                          <span className="text-sm text-muted">No income</span>
                        ) : (
                          <Badge tone={s.savingsPercent >= 0 ? 'done' : 'error'}>
                            {s.savingsPercent}% of income
                          </Badge>
                        )
                      }
                    >
                      <StatAmount value={s.savings} />
                    </StatCard>
                    <StatCard
                      icon={<CalendarDays />}
                      label="Avg. monthly spend"
                      tone="neutral"
                      footer={<Badge tone="neutral">Per month</Badge>}
                    >
                      <StatAmount value={a.averageMonthlySpend} />
                    </StatCard>
                  </StatGrid>
                </section>

                <IncomeExpenseChart data={a.trend} title="Monthly trend" className={cn(cardClass, 'p-4')} />

                <Card title="Spending breakdown">
                  <SegmentedControl
                    label="Break spending down by"
                    options={BY}
                    value={by}
                    onChange={(v) => {
                      setBy(v);
                    }}
                  />
                  {rows.length === 0 ? (
                    <p className="text-sm text-muted">No spending in this period.</p>
                  ) : (
                    <BreakdownBars
                      label={`Spending by ${by === 'method' ? 'payment method' : by}`}
                      tone="expense"
                      rows={rows}
                    />
                  )}
                </Card>

                <Card title={`Budget vs. actual, ${monthName(month)}`}>
                  {budgetLines.length === 0 ? (
                    <div className="grid justify-items-center gap-3 py-2 text-center">
                      <p className="text-sm text-muted">No budget set for {monthName(month)}.</p>
                      <Link
                        to={`/reports/budgets/edit?month=${month}`}
                        className="inline-flex min-h-[var(--control-h)] items-center gap-2 rounded-pill bg-accent-tint px-5 font-semibold text-accent-text hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                      >
                        <Plus className="size-4" aria-hidden="true" />
                        Set monthly budget
                      </Link>
                    </div>
                  ) : (
                    <div className="grid gap-3">
                      {budgetLines.map((l) => (
                        <div key={l.budgetId} className="grid gap-1">
                          <span>{l.name}</span>
                          <BudgetMeter status={l.status} label={l.name} />
                        </div>
                      ))}
                      <Link
                        to={`/reports/budgets?month=${month}`}
                        className="justify-self-start text-sm font-semibold text-accent-text underline-offset-4 hover:underline"
                      >
                        Open budgets
                      </Link>
                    </div>
                  )}
                </Card>

                <p className="text-center text-sm text-muted">
                  Updated {dayjs().format('D MMM, HH:mm')}. Spending is what you bore; transfers, card bill
                  payments and money moved into investments are not spending.
                </p>
              </>
            );
          })()
        : null}
    </div>
  );
}
