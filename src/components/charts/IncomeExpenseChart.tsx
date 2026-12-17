import dayjs from 'dayjs';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatINRCompact, formatINRInline } from '@/domain/money/money';
import { ChartFrame, FiguresTable } from './ChartFrame';

export interface MonthFigures {
  month: string;
  income: number;
  expenses: number;
  savings: number;
}

const short = (month: string) => dayjs(`${month}-01`).format('MMM');
const long = (month: string) => dayjs(`${month}-01`).format('MMMM YYYY');

function TooltipBox({ active, payload }: { active?: boolean; payload?: { payload: MonthFigures }[] }) {
  const p = payload?.[0]?.payload;
  if (!active || !p) return null;
  return (
    <div className="rounded-inner bg-paper-2 px-3 py-2 text-sm shadow-[var(--shadow-raised)] ring-1 ring-rule">
      <p className="font-medium">{long(p.month)}</p>
      <p className="flex items-center gap-2 tabular-nums">
        <span aria-hidden="true" className="size-2.5 rounded-[2px] bg-income" />
        Income {formatINRInline(p.income)}
      </p>
      <p className="flex items-center gap-2 tabular-nums">
        <span aria-hidden="true" className="size-2.5 rounded-[2px] bg-expense" />
        Expenses {formatINRInline(p.expenses)}
      </p>
      <p className="text-muted tabular-nums">Savings {formatINRInline(p.savings)}</p>
    </div>
  );
}

/**
 * Income against expenses per month: two thin bars per month from one zero baseline, one axis.
 * Income is green and expenses red (owner's decision, December 2026: colour carries the meaning);
 * the legend, tooltip and table name them too, so nothing depends on colour alone.
 */
export function IncomeExpenseChart({
  data,
  title = 'Income and expenses',
  className,
}: {
  data: MonthFigures[];
  title?: string;
  className?: string;
}) {
  return (
    <ChartFrame
      title={title}
      className={className}
      legend={[
        { label: 'Income', swatch: 'bg-income' },
        { label: 'Expenses', swatch: 'bg-expense' },
      ]}
      table={
        <FiguresTable
          caption={title}
          columns={['Month', 'Income', 'Expenses', 'Savings']}
          rows={data.map((d) => ({
            key: d.month,
            cells: [
              long(d.month),
              formatINRInline(d.income),
              formatINRInline(d.expenses),
              formatINRInline(d.savings),
            ],
          }))}
        />
      }
    >
      {data.every((d) => d.income === 0 && d.expenses === 0) ? (
        <p className="py-6 text-sm text-muted">No income or expenses in these months yet.</p>
      ) : (
        <div className="h-56">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={data}
              barGap={2}
              barCategoryGap="28%"
              margin={{ top: 8, right: 4, bottom: 0, left: 0 }}
            >
              <CartesianGrid vertical={false} stroke="var(--color-rule)" />
              <XAxis
                dataKey="month"
                tickFormatter={short}
                tickLine={false}
                axisLine={{ stroke: 'var(--color-rule)' }}
                tick={{ fill: 'var(--color-muted)', fontSize: 13 }}
              />
              <YAxis
                tickFormatter={(v: number) => formatINRCompact(v)}
                tickLine={false}
                axisLine={false}
                width={64}
                tick={{ fill: 'var(--color-muted)', fontSize: 13 }}
              />
              <Tooltip content={<TooltipBox />} cursor={{ fill: 'var(--color-paper-3)' }} />
              <Bar
                dataKey="income"
                fill="var(--color-income)"
                maxBarSize={24}
                radius={[4, 4, 0, 0]}
                isAnimationActive={false}
              />
              <Bar
                dataKey="expenses"
                fill="var(--color-expense)"
                maxBarSize={24}
                radius={[4, 4, 0, 0]}
                isAnimationActive={false}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </ChartFrame>
  );
}
