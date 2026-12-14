import dayjs from 'dayjs';
import { useSearchParams } from 'react-router';
import { useLoad } from '@/app/data/use-load';
import { AmountText } from '@/components/common/AmountText';
import { ErrorState } from '@/components/common/ErrorState';
import { SectionHeader } from '@/components/common/SectionHeader';
import { SegmentedControl } from '@/components/common/SegmentedControl';
import { SkeletonRows } from '@/components/common/SkeletonRows';
import { BreakdownBars } from '@/components/charts/BreakdownBars';
import { IncomeExpenseChart } from '@/components/charts/IncomeExpenseChart';
import { BudgetMeter } from '@/components/finance/BudgetMeter';
import { CategoryGlyph } from '@/components/finance/CategoryGlyph';
import { addMonths, monthName, monthOf, monthRange } from '@/domain/budgets/budget';
import { formatDate, todayLocal } from '@/utils/dates';

const RANGES = [
  { value: '1', label: 'This month' },
  { value: '3', label: '3 months' },
  { value: '6', label: '6 months' },
  { value: '12', label: '12 months' },
] as const;
type Range = (typeof RANGES)[number]['value'];

/** Expense analytics (MASTER_REQUIREMENTS §15). */
export function AnalyticsScreen() {
  const [params, setParams] = useSearchParams();
  const today = todayLocal();
  const month = monthOf(today);
  const range: Range = RANGES.find((r) => r.value === params.get('range'))?.value ?? '6';
  const months = Number(range);
  const from = monthRange(addMonths(month, -(months - 1))).from;
  const to = today;
  const data = useLoad(
    async (s) => ({
      breakdown: await s.reports.breakdown(from, to),
      summary: await s.reports.summary(from, to),
      trend: await s.reports.trend(month, Math.max(months, 6)),
      budgets: await s.budgets.overview(month),
    }),
    [from, to, month, months],
  );

  return (
    <div className="grid gap-6 pb-8">
      <SegmentedControl
        label="Period"
        options={RANGES}
        value={range}
        onChange={(v) => {
          setParams({ range: v }, { replace: true });
        }}
      />
      <p className="text-sm text-muted">
        {formatDate(from)} to {formatDate(to)}
      </p>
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
            const { breakdown: b, summary: s, trend, budgets } = data.data;
            const subcategories = b.expenseCategories
              .flatMap((c) => c.children.map((child) => ({ ...child, parent: c.name })))
              .sort((x, y) => y.amount - x.amount);
            const budgetLines = [...(budgets.overall ? [budgets.overall] : []), ...budgets.categories];
            return (
              <>
                <section aria-labelledby="an-io" className="grid gap-1">
                  <SectionHeader title="Income versus expenses" id="an-io" />
                  <div className="flex items-center justify-between border-b border-rule py-2">
                    <span className="text-ink-2">Income</span>
                    <AmountText value={s.income} kind="income" />
                  </div>
                  <div className="flex items-center justify-between border-b border-rule py-2">
                    <span className="text-ink-2">Expenses</span>
                    <AmountText value={s.expenses} kind="expense" />
                  </div>
                  <div className="flex items-center justify-between py-2">
                    <span className="font-medium">
                      Savings{s.savingsPercent === null ? '' : `, ${String(s.savingsPercent)}% of income`}
                    </span>
                    <AmountText value={s.savings} />
                  </div>
                </section>

                <IncomeExpenseChart data={trend} title="Monthly trend" />

                <section aria-labelledby="an-cat" className="grid gap-3">
                  <SectionHeader title="Highest spending categories" id="an-cat" />
                  {b.expenseCategories.length === 0 ? (
                    <p className="text-sm text-muted">No spending in this period.</p>
                  ) : (
                    <BreakdownBars
                      label="Spending by category"
                      rows={b.expenseCategories.map((c) => ({
                        key: String(c.categoryId),
                        label: c.name,
                        icon: <CategoryGlyph icon={c.icon} color={c.color} />,
                        amount: c.amount,
                      }))}
                    />
                  )}
                </section>

                {subcategories.length > 0 ? (
                  <section aria-labelledby="an-sub" className="grid gap-3">
                    <SectionHeader title="Subcategories" id="an-sub" />
                    <BreakdownBars
                      label="Spending by subcategory"
                      rows={subcategories.map((c) => ({
                        key: String(c.categoryId),
                        label: c.name,
                        detail: c.parent,
                        amount: c.amount,
                      }))}
                    />
                  </section>
                ) : null}

                {b.byAccount.length > 0 ? (
                  <section aria-labelledby="an-acc" className="grid gap-3">
                    <SectionHeader title="By account or card" id="an-acc" />
                    <BreakdownBars
                      label="Spending by account"
                      rows={b.byAccount.map((a) => ({ key: String(a.id), label: a.name, amount: a.amount }))}
                    />
                  </section>
                ) : null}

                {b.byMethod.length > 0 ? (
                  <section aria-labelledby="an-method" className="grid gap-3">
                    <SectionHeader title="By payment method" id="an-method" />
                    <BreakdownBars
                      label="Spending by payment method"
                      rows={b.byMethod.map((m) => ({ key: String(m.id), label: m.name, amount: m.amount }))}
                    />
                  </section>
                ) : null}

                <section aria-labelledby="an-budget" className="grid gap-3">
                  <SectionHeader title={`Budget versus actual, ${monthName(month)}`} id="an-budget" />
                  {budgetLines.length === 0 ? (
                    <p className="text-sm text-muted">No budget set for {monthName(month)}.</p>
                  ) : (
                    budgetLines.map((l) => (
                      <div key={l.budgetId} className="grid gap-1">
                        <span>{l.name}</span>
                        <BudgetMeter status={l.status} label={l.name} />
                      </div>
                    ))
                  )}
                </section>
                <p className="text-sm text-muted">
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
