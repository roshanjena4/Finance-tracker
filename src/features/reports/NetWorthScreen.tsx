import { Percent, Rows3, Scale, TrendingDown, TrendingUp } from 'lucide-react';
import { useSearchParams } from 'react-router';
import { useLoad } from '@/app/data/use-load';
import { AmountText } from '@/components/common/AmountText';
import { Badge, type BadgeTone } from '@/components/common/Badge';
import { ErrorState } from '@/components/common/ErrorState';
import { SegmentedControl } from '@/components/common/SegmentedControl';
import { SkeletonRows } from '@/components/common/SkeletonRows';
import { Accordion, StatCard, StatGrid, cardClass } from '@/components/common/Surface';
import { NetWorthChart } from '@/components/charts/NetWorthChart';
import { INVESTMENT_TYPE_LABEL } from '@/components/finance/labels';
import { monthOf } from '@/domain/budgets/budget';
import type { DebtLevel } from '@/services/report-service';
import { cn } from '@/utils/cn';
import { todayLocal } from '@/utils/dates';
import { Row, StatAmount } from './report-ui';

const RANGES = [
  { value: '6', label: '6M' },
  { value: '12', label: '1Y' },
  { value: '24', label: '2Y' },
] as const;

const DEBT_BADGE: Record<DebtLevel, { tone: BadgeTone; word: string }> = {
  low: { tone: 'income', word: 'Low' },
  moderate: { tone: 'owed', word: 'Moderate' },
  high: { tone: 'error', word: 'High' },
};

/** Net worth history (MASTER_REQUIREMENTS §16). */
export function NetWorthScreen() {
  const [params, setParams] = useSearchParams();
  const today = todayLocal();
  const range = RANGES.find((r) => r.value === params.get('range'))?.value ?? '12';
  const data = useLoad(
    async (s) => ({
      history: await s.reports.netWorthHistory(monthOf(today), Number(range), today),
      overview: await s.reports.netWorthOverview(today),
    }),
    [range, today],
  );
  return (
    <div className="grid gap-4 pb-8">
      {data.status === 'loading' ? <SkeletonRows count={5} label="Loading net worth" /> : null}
      {data.status === 'error' ? (
        <ErrorState
          title="Net worth could not load"
          message="Your data is safe. Try again."
          onRetry={data.retry}
        />
      ) : null}
      {data.status === 'ready'
        ? (() => {
            const { sheet, debtRatioBps, debtLevel } = data.data.overview;
            const breakdown: [string, number][] = [
              ['Bank accounts', sheet.bank],
              ['Cash', sheet.cash],
              ...sheet.investments.map((i): [string, number] => [INVESTMENT_TYPE_LABEL[i.type], i.value]),
              ...(sheet.receivables !== 0 ? [['Owed to you', sheet.receivables] as [string, number]] : []),
              ...(sheet.otherAssets !== 0 ? [['Other assets', sheet.otherAssets] as [string, number]] : []),
            ];
            return (
              <>
                <StatGrid label="Today">
                  <StatCard
                    icon={<Scale />}
                    label="Net worth"
                    tone="neutral"
                    footer={<Badge tone="neutral">Assets − liabilities</Badge>}
                  >
                    <StatAmount value={sheet.netWorth} />
                  </StatCard>
                  <StatCard
                    icon={<TrendingUp />}
                    label="Total assets"
                    tone="income"
                    footer={<Badge tone="income">Owned</Badge>}
                  >
                    <span className="[&_.num]:text-income">
                      <StatAmount value={sheet.assets} />
                    </span>
                  </StatCard>
                  <StatCard
                    icon={<TrendingDown />}
                    label="Total liabilities"
                    tone="expense"
                    footer={<Badge tone="error">Owed</Badge>}
                  >
                    <span className="[&_.num]:text-error">
                      <StatAmount value={sheet.liabilities} />
                    </span>
                  </StatCard>
                  <StatCard
                    icon={<Percent />}
                    label="Debt ratio"
                    tone="owed"
                    footer={
                      debtLevel ? (
                        <Badge tone={DEBT_BADGE[debtLevel].tone}>{DEBT_BADGE[debtLevel].word}</Badge>
                      ) : (
                        <span className="text-sm text-muted">No assets yet</span>
                      )
                    }
                  >
                    <span className="font-display text-[clamp(1rem,4.8vw,var(--text-md))] tabular-nums">
                      {debtRatioBps === null ? '—' : `${(debtRatioBps / 100).toFixed(1)}%`}
                    </span>
                  </StatCard>
                </StatGrid>
                <p className="text-sm text-muted">
                  Debt ratio is what you owe as a share of what you own: below 30% is low, 30% to 60%
                  moderate, above 60% high.
                </p>

                <SegmentedControl
                  label="Period"
                  options={RANGES}
                  value={range}
                  onChange={(v) => {
                    setParams({ range: v }, { replace: true });
                  }}
                />
                <NetWorthChart
                  data={data.data.history}
                  title="Net worth by month end"
                  className={cn(cardClass, 'p-4')}
                />

                <Accordion
                  icon={<Rows3 />}
                  title="View breakdown"
                  summary={`${String(breakdown.length + 1 + (sheet.loansOwed !== 0 ? 1 : 0) + (sheet.emiOwed !== 0 ? 1 : 0))} items`}
                >
                  <div>
                    {breakdown.map(([label, value]) => (
                      <Row key={label} label={label}>
                        <AmountText value={value} />
                      </Row>
                    ))}
                    <Row label="Credit cards owed">
                      <AmountText value={sheet.cardsOwed} kind="owed" />
                    </Row>
                    {sheet.loansOwed !== 0 ? (
                      <Row label="Loans you owe">
                        <AmountText value={sheet.loansOwed} kind="owed" />
                      </Row>
                    ) : null}
                    {sheet.emiOwed !== 0 ? (
                      <Row label="EMI still to pay">
                        <AmountText value={sheet.emiOwed} kind="owed" />
                      </Row>
                    ) : null}
                  </div>
                </Accordion>
                <p className="text-sm text-muted">
                  Stocks and mutual funds count at the latest price you had entered by each month end;
                  jewellery and other holdings at what you paid. Blocked IPO money stays in your bank balance
                  and is counted once. Credit limits and entries waiting for review are never counted.
                </p>
              </>
            );
          })()
        : null}
    </div>
  );
}
