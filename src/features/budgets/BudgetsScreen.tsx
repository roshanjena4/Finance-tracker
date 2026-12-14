import { ChevronLeft, ChevronRight, PiggyBank } from 'lucide-react';
import { Link, useSearchParams } from 'react-router';
import { useLoad } from '@/app/data/use-load';
import { AmountText } from '@/components/common/AmountText';
import { Banner } from '@/components/common/Banner';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { IconButton } from '@/components/common/IconButton';
import { SectionHeader } from '@/components/common/SectionHeader';
import { SkeletonRows } from '@/components/common/SkeletonRows';
import { BudgetMeter } from '@/components/finance/BudgetMeter';
import { CategoryGlyph } from '@/components/finance/CategoryGlyph';
import { addMonths, isBudgetMonth, monthName, monthOf } from '@/domain/budgets/budget';
import { todayLocal } from '@/utils/dates';

const linkButton =
  'inline-flex min-h-[var(--control-h-compact)] items-center gap-1 rounded-pill px-3 text-sm font-semibold text-accent-text hover:bg-accent-tint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus';
const primaryLink =
  'inline-flex min-h-[var(--control-h)] items-center justify-center rounded-pill bg-accent px-6 font-semibold text-accent-ink shadow-[var(--edge-lit)] hover:bg-accent-hi focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus';

/** One month's budgets against actual spending (MASTER_REQUIREMENTS §9). */
export function BudgetsScreen() {
  const [params, setParams] = useSearchParams();
  const current = monthOf(todayLocal());
  const param = params.get('month');
  const month = param && isBudgetMonth(param) ? param : current;
  const data = useLoad(
    async (s) => ({
      overview: await s.budgets.overview(month),
      earlier: await s.budgets.earlierPlan(month),
      months: await s.budgets.months(),
    }),
    [month],
  );
  const go = (next: string) => {
    setParams({ month: next }, { replace: true });
  };

  return (
    <div className="grid gap-4 pb-8">
      <div className="flex items-center justify-between gap-2">
        <IconButton
          label={`Previous month, ${monthName(addMonths(month, -1))}`}
          onClick={() => {
            go(addMonths(month, -1));
          }}
        >
          <ChevronLeft className="size-5" aria-hidden="true" />
        </IconButton>
        <h2 className="text-md" aria-live="polite">
          {monthName(month)}
        </h2>
        <IconButton
          label={`Next month, ${monthName(addMonths(month, 1))}`}
          onClick={() => {
            go(addMonths(month, 1));
          }}
        >
          <ChevronRight className="size-5" aria-hidden="true" />
        </IconButton>
      </div>

      {data.status === 'loading' ? <SkeletonRows count={4} label="Loading budgets" /> : null}
      {data.status === 'error' ? (
        <ErrorState
          title="Budgets could not load"
          message="Your data is safe. Try again."
          onRetry={data.retry}
        />
      ) : null}
      {data.status === 'ready'
        ? (() => {
            const { overview, earlier, months } = data.data;
            const editTo = `/reports/budgets/edit?month=${month}`;
            const hasBudget = overview.overall !== null || overview.categories.length > 0;
            const over = [...(overview.overall ? [overview.overall] : []), ...overview.categories].filter(
              (l) => l.status.level === 'exceeded',
            );
            return (
              <>
                <div className="flex items-baseline justify-between gap-4 border-b border-rule pb-3">
                  <span className="text-sm text-muted">Spent in {monthName(month)}</span>
                  <AmountText value={overview.spent} size="headline" />
                </div>

                {!hasBudget ? (
                  <EmptyState
                    icon={<PiggyBank />}
                    title={`No budget for ${monthName(month)}`}
                    action={
                      <div className="flex flex-wrap gap-2">
                        {earlier ? (
                          <Link to={`${editTo}&from=${earlier.month}`} className={primaryLink}>
                            Start from {monthName(earlier.month)}
                          </Link>
                        ) : null}
                        <Link to={editTo} className={earlier ? linkButton : primaryLink}>
                          {earlier ? 'Start empty' : 'Set a budget'}
                        </Link>
                      </div>
                    }
                  >
                    <p>
                      Budgets are set by you for each month. Nothing is carried over unless you choose to
                      start from an earlier month.
                    </p>
                  </EmptyState>
                ) : (
                  <>
                    {over.length > 0 ? (
                      <Banner tone="error">
                        {over.length === 1
                          ? `${over[0]?.name ?? 'A budget'} is over budget.`
                          : `${String(over.length)} budgets are over budget.`}
                      </Banner>
                    ) : null}
                    {overview.overall ? (
                      <section aria-labelledby="budget-overall" className="grid gap-2">
                        <SectionHeader title="All spending" id="budget-overall" />
                        <BudgetMeter status={overview.overall.status} label="All spending" />
                      </section>
                    ) : null}
                    {overview.categories.length > 0 ? (
                      <section aria-labelledby="budget-categories" className="grid gap-1">
                        <SectionHeader title="By category" id="budget-categories" />
                        <ul className="divide-y divide-rule">
                          {overview.categories.map((line) => (
                            <li key={line.budgetId} className="grid gap-2 py-3">
                              <div className="flex items-center gap-3">
                                <CategoryGlyph icon={line.icon} color={line.color} />
                                <span className="min-w-0">
                                  <span className="block truncate font-medium">{line.name}</span>
                                  {line.parentName ? (
                                    <span className="block truncate text-sm text-muted">
                                      In {line.parentName}
                                    </span>
                                  ) : null}
                                </span>
                              </div>
                              <BudgetMeter status={line.status} label={line.name} />
                            </li>
                          ))}
                        </ul>
                      </section>
                    ) : null}
                    <Link to={editTo} className={`${linkButton} justify-self-start`}>
                      Change budgets
                    </Link>
                  </>
                )}

                {overview.unbudgeted.length > 0 ? (
                  <section aria-labelledby="budget-unbudgeted" className="grid gap-1">
                    <SectionHeader title="Spending without a budget" id="budget-unbudgeted" />
                    <ul className="divide-y divide-rule">
                      {overview.unbudgeted.map((c) => (
                        <li key={c.categoryId} className="flex min-h-[var(--row-1)] items-center gap-3 py-2">
                          <CategoryGlyph icon={c.icon} color={c.color} />
                          <span className="min-w-0 flex-1 truncate">{c.name}</span>
                          <AmountText value={c.spent} kind="balance" />
                        </li>
                      ))}
                    </ul>
                  </section>
                ) : null}

                {months.filter((m) => m !== month).length > 0 ? (
                  <section aria-labelledby="budget-history" className="grid gap-2">
                    <SectionHeader title="Other months with budgets" id="budget-history" />
                    <ul className="flex flex-wrap gap-2">
                      {months
                        .filter((m) => m !== month)
                        .map((m) => (
                          <li key={m}>
                            <Link
                              to={`/reports/budgets?month=${m}`}
                              replace
                              className="inline-flex min-h-[var(--control-h-compact)] items-center rounded-pill bg-paper-3 px-3 text-sm hover:bg-rule focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                            >
                              {monthName(m)}
                            </Link>
                          </li>
                        ))}
                    </ul>
                  </section>
                ) : null}
                <p className="text-sm text-muted">
                  Spending counts what you bear: your share of shared bills, card purchases when made, and
                  refunds in the month they arrive. Recurring entries count only once you confirm them.
                </p>
              </>
            );
          })()
        : null}
    </div>
  );
}
