import { Download, FileSpreadsheet, FileText } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useFinance } from '@/app/data/finance-context';
import { useLoad } from '@/app/data/use-load';
import { AmountText } from '@/components/common/AmountText';
import { Button } from '@/components/common/Button';
import { ErrorState } from '@/components/common/ErrorState';
import { MonthSwitcher } from '@/components/common/MonthSwitcher';
import { SectionHeader } from '@/components/common/SectionHeader';
import { SkeletonRows } from '@/components/common/SkeletonRows';
import { BreakdownBars } from '@/components/charts/BreakdownBars';
import { BudgetMeter } from '@/components/finance/BudgetMeter';
import { CategoryGlyph } from '@/components/finance/CategoryGlyph';
import { INVESTMENT_TYPE_LABEL } from '@/components/finance/labels';
import { isBudgetMonth, monthOf } from '@/domain/budgets/budget';
import { formatINRInline } from '@/domain/money/money';
import { formatDate, todayLocal } from '@/utils/dates';
import { ExportConfirm, type PendingExport } from './ExportConfirm';
import { reportExports } from './export/report-exports';

function Row({
  label,
  detail,
  children,
  strong,
}: {
  label: string;
  detail?: string | undefined;
  children: React.ReactNode;
  strong?: boolean;
}) {
  return (
    <div className="flex min-h-[var(--row-1)] items-center justify-between gap-4 border-b border-rule py-2 last:border-b-0">
      <span className="min-w-0">
        <span className={strong ? 'block font-medium' : 'block text-ink-2'}>{label}</span>
        {detail ? <span className="block text-sm text-muted">{detail}</span> : null}
      </span>
      {children}
    </div>
  );
}

/** The monthly report (MASTER_REQUIREMENTS §15). */
export function MonthlyReportScreen() {
  const [params, setParams] = useSearchParams();
  const today = todayLocal();
  const current = monthOf(today);
  const param = params.get('month');
  const month = param && isBudgetMonth(param) && param <= current ? param : current;
  const data = useLoad((s) => s.reports.monthReport(month, today), [month, today]);
  const { services } = useFinance();
  const [pending, setPending] = useState<PendingExport | null>(null);

  return (
    <div className="grid gap-6 pb-8">
      <MonthSwitcher
        month={month}
        latest={current}
        onChange={(m) => {
          setParams({ month: m }, { replace: true });
        }}
      />
      {data.status === 'loading' ? <SkeletonRows count={6} label="Loading the report" /> : null}
      {data.status === 'error' ? (
        <ErrorState
          title="The report could not load"
          message="Your data is safe. Try again."
          onRetry={data.retry}
        />
      ) : null}
      {data.status === 'ready'
        ? (() => {
            const r = data.data;
            const ex = reportExports(r.month, today, services);
            const budgetLines = [...(r.budgets.overall ? [r.budgets.overall] : []), ...r.budgets.categories];
            return (
              <>
                {month === current ? (
                  <p className="text-sm text-muted">This month so far, up to {formatDate(r.asOf)}.</p>
                ) : null}
                <section aria-labelledby="mr-summary">
                  <SectionHeader title="Summary" id="mr-summary" />
                  <Row label="Income">
                    <AmountText value={r.summary.income} kind="income" />
                  </Row>
                  <Row label="Expenses" detail="Your share, less refunds">
                    <AmountText value={r.summary.expenses} kind="expense" />
                  </Row>
                  <Row
                    label="Savings"
                    strong
                    detail={
                      r.summary.savingsPercent === null
                        ? 'No income this month'
                        : `${String(r.summary.savingsPercent)}% of income`
                    }
                  >
                    <AmountText value={r.summary.savings} size="headline" />
                  </Row>
                  {r.summary.gains !== 0 ? (
                    <Row label="Realised gains" detail="From sales; not counted in income or savings">
                      <AmountText value={r.summary.gains} />
                    </Row>
                  ) : null}
                </section>

                {r.expenseCategories.length > 0 ? (
                  <section aria-labelledby="mr-categories" className="grid gap-3">
                    <SectionHeader title="Spending by category" id="mr-categories" />
                    <BreakdownBars
                      label="Spending by category"
                      rows={r.expenseCategories.map((c) => ({
                        key: String(c.categoryId),
                        label: c.name,
                        detail:
                          c.children.length > 0
                            ? c.children.map((s) => `${s.name} ${formatINRInline(s.amount)}`).join(', ')
                            : undefined,
                        icon: <CategoryGlyph icon={c.icon} color={c.color} />,
                        amount: c.amount,
                      }))}
                    />
                  </section>
                ) : null}

                {r.incomeCategories.length > 0 ? (
                  <section aria-labelledby="mr-income">
                    <SectionHeader title="Income by category" id="mr-income" />
                    {r.incomeCategories.map((c) => (
                      <Row key={c.categoryId} label={c.name}>
                        <AmountText value={c.amount} kind="income" />
                      </Row>
                    ))}
                  </section>
                ) : null}

                <section aria-labelledby="mr-balances">
                  <SectionHeader title={`Balances on ${formatDate(r.asOf)}`} id="mr-balances" />
                  {r.accounts.map((a) => (
                    <Row key={a.id} label={a.name} detail={a.kind === 'credit_card' ? 'Owed' : undefined}>
                      <AmountText value={a.balance} kind={a.kind === 'credit_card' ? 'owed' : 'balance'} />
                    </Row>
                  ))}
                </section>

                {r.cards.length > 0 ? (
                  <section aria-labelledby="mr-cards">
                    <SectionHeader title="Credit cards" id="mr-cards" />
                    {r.cards.map((c) => {
                      const s = c.statements.at(-1);
                      return (
                        <Row
                          key={c.cardId}
                          label={c.name}
                          detail={`${s ? `Statement ${formatINRInline(s.totalDue)}, due ${formatDate(s.statement.dueDate)}, ${formatINRInline(s.remaining)} still due. ` : 'No statement this month. '}Paid ${formatINRInline(c.payments)} this month.`}
                        >
                          <Link
                            to={`/cards/${String(c.cardId)}`}
                            className="text-sm font-semibold text-accent-text underline-offset-4 hover:underline"
                          >
                            Open
                          </Link>
                        </Row>
                      );
                    })}
                  </section>
                ) : null}

                {r.investments.holdings.length > 0 ? (
                  <section aria-labelledby="mr-investments">
                    <SectionHeader title="Investments" id="mr-investments" />
                    {r.investments.holdings.map((h) => (
                      <Row key={h.id} label={h.name} detail={INVESTMENT_TYPE_LABEL[h.type]}>
                        <AmountText value={h.value} kind="investment" />
                      </Row>
                    ))}
                    <Row label="Interest and dividends this month">
                      <AmountText value={r.investments.income} kind="income" />
                    </Row>
                    <Row label="Realised gains this month">
                      <AmountText value={r.investments.realized} />
                    </Row>
                    <Row label="Unrealised gain" detail="Stocks and funds at the latest price you entered">
                      <AmountText value={r.investments.unrealized} />
                    </Row>
                  </section>
                ) : null}

                {r.loans.length > 0 ? (
                  <section aria-labelledby="mr-loans">
                    <SectionHeader title="Loans given" id="mr-loans" />
                    {r.loans.map((l) => (
                      <Row
                        key={l.id}
                        label={l.person ? `${l.name}, ${l.person}` : l.name}
                        detail={`Lent ${formatINRInline(l.lent)}, repaid ${formatINRInline(l.repaid)}, interest ${formatINRInline(l.interest)} this month`}
                      >
                        <AmountText value={l.outstanding} kind="investment" />
                      </Row>
                    ))}
                  </section>
                ) : null}

                <section aria-labelledby="mr-sheet">
                  <SectionHeader title="Assets and liabilities" id="mr-sheet" />
                  <Row label="Bank accounts">
                    <AmountText value={r.sheet.bank} />
                  </Row>
                  <Row label="Cash">
                    <AmountText value={r.sheet.cash} />
                  </Row>
                  <Row label="Investments and assets">
                    <AmountText value={r.sheet.investmentsTotal} />
                  </Row>
                  {r.sheet.receivables !== 0 ? (
                    <Row label="Owed to you">
                      <AmountText value={r.sheet.receivables} />
                    </Row>
                  ) : null}
                  <Row label="Total assets" strong>
                    <AmountText value={r.sheet.assets} />
                  </Row>
                  <Row label="Credit cards owed">
                    <AmountText value={r.sheet.cardsOwed} kind="owed" />
                  </Row>
                  {r.sheet.loansOwed !== 0 ? (
                    <Row label="Loans you owe">
                      <AmountText value={r.sheet.loansOwed} kind="owed" />
                    </Row>
                  ) : null}
                  <Row label="Total liabilities" strong>
                    <AmountText value={r.sheet.liabilities} />
                  </Row>
                  <Row label="Net worth" strong>
                    <AmountText value={r.sheet.netWorth} size="headline" />
                  </Row>
                </section>

                {budgetLines.length > 0 ? (
                  <section aria-labelledby="mr-budgets" className="grid gap-3">
                    <SectionHeader title="Budget performance" id="mr-budgets" />
                    {budgetLines.map((l) => (
                      <div key={l.budgetId} className="grid gap-1">
                        <span>{l.name}</span>
                        <BudgetMeter status={l.status} label={l.name} />
                      </div>
                    ))}
                  </section>
                ) : null}

                <section aria-labelledby="mr-export" className="grid gap-2">
                  <SectionHeader title="Export this report" id="mr-export" />
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="secondary"
                      icon={<FileText className="size-4" aria-hidden="true" />}
                      onClick={() => {
                        setPending(ex.pdf);
                      }}
                    >
                      PDF
                    </Button>
                    <Button
                      variant="secondary"
                      icon={<FileSpreadsheet className="size-4" aria-hidden="true" />}
                      onClick={() => {
                        setPending(ex.xlsx);
                      }}
                    >
                      Excel
                    </Button>
                    <Link
                      to={`/reports/export?from=${r.month}-01&to=${r.asOf}`}
                      className="inline-flex min-h-[var(--control-h)] items-center gap-2 rounded-pill px-4 font-semibold text-accent-text hover:bg-accent-tint focus-visible:outline-2 focus-visible:outline-focus"
                    >
                      <Download className="size-4" aria-hidden="true" />
                      Transactions as CSV
                    </Link>
                  </div>
                </section>
              </>
            );
          })()
        : null}
      <ExportConfirm
        pending={pending}
        onClose={() => {
          setPending(null);
        }}
      />
    </div>
  );
}
