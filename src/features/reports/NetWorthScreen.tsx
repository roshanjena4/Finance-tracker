import { useSearchParams } from 'react-router';
import { useLoad } from '@/app/data/use-load';
import { AmountText } from '@/components/common/AmountText';
import { ErrorState } from '@/components/common/ErrorState';
import { SectionHeader } from '@/components/common/SectionHeader';
import { SegmentedControl } from '@/components/common/SegmentedControl';
import { SkeletonRows } from '@/components/common/SkeletonRows';
import { NetWorthChart } from '@/components/charts/NetWorthChart';
import { INVESTMENT_TYPE_LABEL } from '@/components/finance/labels';
import { LedgerTally } from '@/components/finance/LedgerTally';
import { monthOf } from '@/domain/budgets/budget';
import { todayLocal } from '@/utils/dates';

const RANGES = [
  { value: '6', label: '6 months' },
  { value: '12', label: '12 months' },
  { value: '24', label: '2 years' },
] as const;

/** Net worth history (MASTER_REQUIREMENTS §16). */
export function NetWorthScreen() {
  const [params, setParams] = useSearchParams();
  const today = todayLocal();
  const range = RANGES.find((r) => r.value === params.get('range'))?.value ?? '12';
  const data = useLoad(
    async (s) => ({
      history: await s.reports.netWorthHistory(monthOf(today), Number(range), today),
      sheet: await s.reports.balanceSheet(today),
    }),
    [range, today],
  );
  return (
    <div className="grid gap-6 pb-8">
      {data.status === 'loading' ? <SkeletonRows count={5} label="Loading net worth" /> : null}
      {data.status === 'error' ? (
        <ErrorState
          title="Net worth could not load"
          message="Your data is safe. Try again."
          onRetry={data.retry}
        />
      ) : null}
      {data.status === 'ready' ? (
        <>
          <LedgerTally
            assets={data.data.sheet.assets}
            liabilities={data.data.sheet.liabilities}
            netWorth={data.data.sheet.netWorth}
            links={{
              assets: '/accounts',
              liabilities: '/accounts?kind=credit_card',
              netWorth: '/reports/month',
            }}
          />
          <SegmentedControl
            label="Period"
            options={RANGES}
            value={range}
            onChange={(v) => {
              setParams({ range: v }, { replace: true });
            }}
          />
          <NetWorthChart data={data.data.history} title="Net worth by month end" />
          <section aria-labelledby="nw-assets">
            <SectionHeader title="What makes it up today" id="nw-assets" />
            {(
              [
                ['Bank accounts', data.data.sheet.bank],
                ['Cash', data.data.sheet.cash],
                ...data.data.sheet.investments.map((i): [string, number] => [
                  INVESTMENT_TYPE_LABEL[i.type],
                  i.value,
                ]),
                ...(data.data.sheet.receivables !== 0 ? [['Owed to you', data.data.sheet.receivables]] : []),
                ...(data.data.sheet.otherAssets !== 0 ? [['Other assets', data.data.sheet.otherAssets]] : []),
              ] as [string, number][]
            ).map(([label, value]) => (
              <div
                key={label}
                className="flex min-h-[var(--row-1)] items-center justify-between border-b border-rule py-2"
              >
                <span className="text-ink-2">{label}</span>
                <AmountText value={value} />
              </div>
            ))}
            <div className="flex min-h-[var(--row-1)] items-center justify-between py-2">
              <span className="text-ink-2">Credit cards owed</span>
              <AmountText value={data.data.sheet.cardsOwed} kind="owed" />
            </div>
            {data.data.sheet.loansOwed !== 0 ? (
              <div className="flex min-h-[var(--row-1)] items-center justify-between border-t border-rule py-2">
                <span className="text-ink-2">Loans you owe</span>
                <AmountText value={data.data.sheet.loansOwed} kind="owed" />
              </div>
            ) : null}
          </section>
          <p className="text-sm text-muted">
            Stocks and mutual funds count at the latest price you had entered by each month end; jewellery and
            other holdings at what you paid. Blocked IPO money stays in your bank balance and is counted once.
            Credit limits and entries waiting for review are never counted.
          </p>
        </>
      ) : null}
    </div>
  );
}
