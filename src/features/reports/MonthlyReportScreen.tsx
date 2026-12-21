import { FileSpreadsheet, FileText, Percent, PiggyBank, Sheet, TrendingDown, TrendingUp } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useFinance } from '@/app/data/finance-context';
import { useLoad } from '@/app/data/use-load';
import { AmountText } from '@/components/common/AmountText';
import { Badge } from '@/components/common/Badge';
import { ErrorState } from '@/components/common/ErrorState';
import { MonthSwitcher } from '@/components/common/MonthSwitcher';
import { SkeletonRows } from '@/components/common/SkeletonRows';
import { Accordion, Card, StatCard, StatGrid } from '@/components/common/Surface';
import { BreakdownBars } from '@/components/charts/BreakdownBars';
import { BudgetMeter } from '@/components/finance/BudgetMeter';
import { CategoryGlyph } from '@/components/finance/CategoryGlyph';
import { INVESTMENT_TYPE_LABEL } from '@/components/finance/labels';
import { isBudgetMonth, monthOf } from '@/domain/budgets/budget';
import { formatINR, formatINRInline } from '@/domain/money/money';
import { formatDate, todayLocal } from '@/utils/dates';
import { ExportConfirm, type PendingExport } from './ExportConfirm';
import { reportExports } from './export/report-exports';
import { Row, StatAmount } from './report-ui';

const exportButton =
  'grid min-h-[var(--row-1)] min-w-0 place-items-center gap-1 rounded-inner bg-paper-3 px-2 py-2 text-sm font-semibold text-ink hover:bg-rule focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus';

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
    <div className="grid gap-4 pb-8">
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
            const inAccounts = r.sheet.bank + r.sheet.cash;
            return (
              <>
                {month === current ? (
                  <p className="text-sm text-muted">This month so far, up to {formatDate(r.asOf)}.</p>
                ) : null}

                <StatGrid label="Summary">
                  <StatCard
                    icon={<TrendingUp />}
                    label="Income"
                    tone="income"
                    footer={<Badge tone="income">Money in</Badge>}
                  >
                    <StatAmount value={r.summary.income} kind="income" />
                  </StatCard>
                  <StatCard
                    icon={<TrendingDown />}
                    label="Expenses"
                    tone="expense"
                    footer={<Badge tone="error">Your share</Badge>}
                  >
                    <StatAmount value={r.summary.expenses} kind="expense" />
                  </StatCard>
                  <StatCard
                    icon={<PiggyBank />}
                    label="Savings"
                    tone={r.summary.savings >= 0 ? 'income' : 'expense'}
                    footer={<span className="text-sm text-muted">Income minus expenses</span>}
                  >
                    <StatAmount value={r.summary.savings} />
                  </StatCard>
                  <StatCard
                    icon={<Percent />}
                    label="Savings rate"
                    tone="accent"
                    footer={
                      <span className="text-sm text-muted">
                        {r.summary.savingsPercent === null ? 'No income this month' : 'Of income saved'}
                      </span>
                    }
                  >
                    <span className="font-display text-[clamp(1rem,4.8vw,var(--text-md))] tabular-nums">
                      {r.summary.savingsPercent === null ? '—' : `${String(r.summary.savingsPercent)}%`}
                    </span>
                  </StatCard>
                </StatGrid>
                {r.summary.gains !== 0 ? (
                  <p className="text-sm text-muted">
                    Realised gains from sales this month: {formatINRInline(r.summary.gains)} (not counted in
                    income or savings).
                  </p>
                ) : null}

                <Card title="Spending by category">
                  {r.expenseCategories.length === 0 ? (
                    <p className="text-sm text-muted">No spending this month.</p>
                  ) : (
                    <BreakdownBars
                      label="Spending by category"
                      tone="expense"
                      rows={r.expenseCategories.map((c) => ({
                        key: String(c.categoryId),
                        label: c.name,
                        detail:
                          c.children.length > 0
                            ? c.children.map((s) => `${s.name} ${formatINRInline(s.amount)}`).join(', ')
                            : undefined,
                        icon: <CategoryGlyph icon={c.icon} color={c.color} />,
                        amount: c.amount,
                        share: c.share,
                      }))}
                    />
                  )}
                </Card>

                {r.incomeCategories.length > 0 ? (
                  <Card title="Income by category">
                    <BreakdownBars
                      label="Income by category"
                      tone="income"
                      rows={r.incomeCategories.map((c) => ({
                        key: String(c.categoryId),
                        label: c.name,
                        icon: <CategoryGlyph icon={c.icon} color={c.color} />,
                        amount: c.amount,
                        share: c.share,
                      }))}
                    />
                  </Card>
                ) : null}

                <Accordion
                  title={`Account balances on ${formatDate(r.asOf)}`}
                  summary={<>In bank and cash: {formatINR(inAccounts)}</>}
                >
                  {r.accounts.map((a) => (
                    <Row key={a.id} label={a.name} detail={a.kind === 'credit_card' ? 'Owed' : undefined}>
                      <AmountText value={a.balance} kind={a.kind === 'credit_card' ? 'owed' : 'balance'} />
                    </Row>
                  ))}
                </Accordion>

                <Accordion
                  title="Assets and liabilities"
                  summary={<>Net worth: {formatINR(r.sheet.netWorth)}</>}
                >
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
                  {r.sheet.emiOwed !== 0 ? (
                    <Row label="EMI still to pay">
                      <AmountText value={r.sheet.emiOwed} kind="owed" />
                    </Row>
                  ) : null}
                  <Row label="Total liabilities" strong>
                    <AmountText value={r.sheet.liabilities} />
                  </Row>
                  <Row label="Net worth" strong>
                    <AmountText value={r.sheet.netWorth} size="headline" />
                  </Row>
                </Accordion>

                {r.cards.length > 0 ? (
                  <Accordion
                    title="Credit cards"
                    summary={<>Owed: {formatINR(r.cards.reduce((s, c) => s + c.owed, 0))}</>}
                  >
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
                  </Accordion>
                ) : null}

                {r.investments.holdings.length > 0 ? (
                  <Accordion
                    title="Investments"
                    summary={<>Worth: {formatINR(r.investments.holdings.reduce((s, h) => s + h.value, 0))}</>}
                  >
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
                  </Accordion>
                ) : null}

                {r.loans.length > 0 ? (
                  <Accordion
                    title="Loans given"
                    summary={<>Outstanding: {formatINR(r.loans.reduce((s, l) => s + l.outstanding, 0))}</>}
                  >
                    {r.loans.map((l) => (
                      <Row
                        key={l.id}
                        label={l.person ? `${l.name}, ${l.person}` : l.name}
                        detail={`Lent ${formatINRInline(l.lent)}, repaid ${formatINRInline(l.repaid)}, interest ${formatINRInline(l.interest)} this month`}
                      >
                        <AmountText value={l.outstanding} kind="investment" />
                      </Row>
                    ))}
                  </Accordion>
                ) : null}

                {budgetLines.length > 0 ? (
                  <Accordion
                    title="Budget performance"
                    summary={
                      <>
                        {budgetLines.filter((l) => l.status.level === 'exceeded').length} of{' '}
                        {budgetLines.length} over budget
                      </>
                    }
                  >
                    <div className="grid gap-3">
                      {budgetLines.map((l) => (
                        <div key={l.budgetId} className="grid gap-1">
                          <span>{l.name}</span>
                          <BudgetMeter status={l.status} label={l.name} />
                        </div>
                      ))}
                    </div>
                  </Accordion>
                ) : null}

                <Card title="Export report">
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      className={exportButton}
                      onClick={() => {
                        setPending(ex.pdf);
                      }}
                    >
                      <FileText className="size-5" aria-hidden="true" />
                      PDF
                    </button>
                    <button
                      type="button"
                      className={exportButton}
                      onClick={() => {
                        setPending(ex.xlsx);
                      }}
                    >
                      <FileSpreadsheet className="size-5" aria-hidden="true" />
                      Excel
                    </button>
                    <button
                      type="button"
                      className={exportButton}
                      onClick={() => {
                        setPending(ex.csv);
                      }}
                    >
                      <Sheet className="size-5" aria-hidden="true" />
                      CSV
                    </button>
                  </div>
                  <p className="text-sm text-muted">
                    Each file covers {month === current ? 'this month so far' : 'the whole month'} and is not
                    encrypted.
                  </p>
                </Card>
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
