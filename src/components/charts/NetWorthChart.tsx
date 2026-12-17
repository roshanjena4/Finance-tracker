import dayjs from 'dayjs';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatINRCompact, formatINRInline } from '@/domain/money/money';
import { ChartFrame, FiguresTable } from './ChartFrame';

export interface NetWorthPoint {
  month: string;
  asOf: string;
  assets: number;
  liabilities: number;
  netWorth: number;
}

const short = (month: string) => dayjs(`${month}-01`).format('MMM YY');

function TooltipBox({ active, payload }: { active?: boolean; payload?: { payload: NetWorthPoint }[] }) {
  const p = payload?.[0]?.payload;
  if (!active || !p) return null;
  return (
    <div className="rounded-inner bg-paper-2 px-3 py-2 text-sm shadow-[var(--shadow-raised)] ring-1 ring-rule">
      <p className="font-medium">{dayjs(p.asOf).format('D MMM YYYY')}</p>
      <p className="tabular-nums">Net worth {formatINRInline(p.netWorth)}</p>
      <p className="text-muted tabular-nums">Assets {formatINRInline(p.assets)}</p>
      <p className="text-muted tabular-nums">Liabilities {formatINRInline(p.liabilities)}</p>
    </div>
  );
}

/** Month-end net worth as one 2px line; a single series needs no legend. */
export function NetWorthChart({
  data,
  title = 'Net worth',
  className,
}: {
  data: NetWorthPoint[];
  title?: string;
  className?: string;
}) {
  return (
    <ChartFrame
      title={title}
      className={className}
      table={
        <FiguresTable
          caption={title}
          columns={['Month end', 'Assets', 'Liabilities', 'Net worth']}
          rows={data.map((d) => ({
            key: d.month,
            cells: [
              dayjs(d.asOf).format('D MMM YYYY'),
              formatINRInline(d.assets),
              formatINRInline(d.liabilities),
              formatINRInline(d.netWorth),
            ],
          }))}
        />
      }
    >
      {data.every((d) => d.netWorth === 0) ? (
        <p className="py-6 text-sm text-muted">Nothing recorded in these months yet.</p>
      ) : (
        <div className="h-56">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data} margin={{ top: 12, right: 12, bottom: 0, left: 0 }}>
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
              <Tooltip content={<TooltipBox />} cursor={{ stroke: 'var(--color-muted)', strokeWidth: 1 }} />
              <Line
                type="linear"
                dataKey="netWorth"
                stroke="var(--color-chart-line)"
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
                dot={{
                  r: 4,
                  fill: 'var(--color-chart-line)',
                  stroke: 'var(--color-paper-2)',
                  strokeWidth: 2,
                }}
                activeDot={{
                  r: 6,
                  fill: 'var(--color-chart-line)',
                  stroke: 'var(--color-paper-2)',
                  strokeWidth: 2,
                }}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </ChartFrame>
  );
}
