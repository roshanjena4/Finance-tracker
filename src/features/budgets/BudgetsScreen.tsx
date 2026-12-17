import { ChevronLeft, ChevronRight, PiggyBank, Plus } from 'lucide-react';
import { Link, useSearchParams } from 'react-router';
import { useLoad } from '@/app/data/use-load';
import { AmountText } from '@/components/common/AmountText';
import { Banner } from '@/components/common/Banner';
import { ErrorState } from '@/components/common/ErrorState';
import { IconButton } from '@/components/common/IconButton';
import { SectionHeader } from '@/components/common/SectionHeader';
import { SkeletonRows } from '@/components/common/SkeletonRows';
import { Card, cardClass } from '@/components/common/Surface';
import { BudgetMeter } from '@/components/finance/BudgetMeter';
import { CategoryGlyph } from '@/components/finance/CategoryGlyph';
import { addMonths, isBudgetMonth, monthName, monthOf } from '@/domain/budgets/budget';
import { formatINRInline } from '@/domain/money/money';
import { cn } from '@/utils/cn';
import { todayLocal } from '@/utils/dates';

const linkButton =
  'inline-flex min-h-[var(--control-h-compact)] items-center gap-1 rounded-pill px-3 text-sm font-semibold text-accent-text hover:bg-accent-tint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus';
const primaryLink =
  'inline-flex min-h-[var(--control-h)] items-center justify-center gap-2 rounded-pill bg-accent px-5 font-semibold text-accent-ink shadow-[var(--edge-lit)] hover:bg-accent-hi focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus';
const secondaryLink =
  'inline-flex min-h-[var(--control-h)] items-center justify-center rounded-pill bg-paper-3 px-5 font-semibold text-ink hover:bg-rule focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus';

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
                <div className={cn(cardClass, 'grid gap-1 p-4')}>
                  <span className="text-sm text-ink-2">Unbudgeted spend</span>
                  <span className="flex flex-wrap items-baseline gap-x-2">
                    <AmountText value={overview.unbudgetedSpent} kind="expense" size="headline" />
                    <span className="text-sm text-muted">{month === current ? 'spent so far' : 'spent'}</span>
                  </span>
                  <span className="text-sm text-muted">
                    Of {formatINRInline(overview.spent)} spent in {monthName(month)}; spending no category
                    budget covers.
                  </span>
                </div>

                {!hasBudget ? (
                  <section
                    aria-labelledby="budget-setup"
                    className={cn(cardClass, 'grid justify-items-center gap-3 px-4 py-6 text-center')}
                  >
                    <span className="grid size-14 place-items-center rounded-pill bg-paper-3 text-ink-2">
                      <PiggyBank className="size-7" aria-hidden="true" />
                    </span>
                    <h2 id="budget-setup" className="text-md">
                      No budget for {monthName(month)}
                    </h2>
                    <p className="text-sm text-ink-2">Set monthly limits to track your spending.</p>
                    <div className="grid w-full grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] gap-2">
                      <Link to={editTo} className={primaryLink}>
                        <Plus className="size-4" aria-hidden="true" />
                        Create budget
                      </Link>
                      {earlier ? (
                        <Link to={`${editTo}&from=${earlier.month}`} className={secondaryLink}>
                          {earlier.month === addMonths(month, -1)
                            ? 'Copy last month'
                            : `Copy ${monthName(earlier.month)}`}
                        </Link>
                      ) : null}
                    </div>
                    <p className="text-xs text-muted">
                      Nothing is carried over unless you choose to copy an earlier month.
                    </p>
                  </section>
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
                      <Card title="All spending">
                        <BudgetMeter status={overview.overall.status} label="All spending" />
                      </Card>
                    ) : null}
                    {overview.categories.length > 0 ? (
                      <Card title="By category">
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
                      </Card>
                    ) : null}
                    <Link to={editTo} className={`${linkButton} justify-self-start`}>
                      Change budgets
                    </Link>
                  </>
                )}

                {overview.unbudgeted.length > 0 ? (
                  <Card title="Unbudgeted categories">
                    <ul className="divide-y divide-rule">
                      {overview.unbudgeted.map((c) => (
                        <li
                          key={c.categoryId}
                          className="grid min-h-[var(--row-2)] grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 py-2"
                        >
                          <CategoryGlyph icon={c.icon} color={c.color} />
                          <span className="min-w-0">
                            <span className="block truncate font-medium">{c.name}</span>
                            <AmountText value={c.spent} kind="expense" />
                          </span>
                          <Link
                            to={`${editTo}&category=${String(c.categoryId)}`}
                            aria-label={`Set a limit for ${c.name}`}
                            className="inline-flex min-h-[var(--control-h-compact)] items-center gap-1 rounded-pill px-3 text-sm font-semibold text-accent-text shadow-[inset_0_0_0_1px_var(--color-field-edge)] hover:bg-accent-tint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                          >
                            <Plus className="size-4" aria-hidden="true" />
                            Set limit
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </Card>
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
