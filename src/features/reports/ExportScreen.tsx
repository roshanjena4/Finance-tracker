import { FileSpreadsheet, FileText, Sheet } from 'lucide-react';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { useFinance } from '@/app/data/finance-context';
import { Banner } from '@/components/common/Banner';
import { Button } from '@/components/common/Button';
import { Card } from '@/components/common/Surface';
import { PickerField } from '@/components/forms/PickerField';
import { TextField } from '@/components/forms/TextField';
import { addMonths, isBudgetMonth, monthName, monthOf, monthRange } from '@/domain/budgets/budget';
import { isCalendarDate } from '@/domain/recurring/schedule';
import { cn } from '@/utils/cn';
import { formatDate, todayLocal } from '@/utils/dates';
import { ExportConfirm, type PendingExport } from './ExportConfirm';
import { PRESETS, presetRange, type Preset } from './export/date-presets';
import { reportExports } from './export/report-exports';

/** How many past months the report picker offers (this month first). */
const MONTHS_OFFERED = 24;

/** Exports (MASTER_REQUIREMENTS §15): made on the phone, each after an explicit confirmation. */
export function ExportScreen() {
  const { services } = useFinance();
  const [params] = useSearchParams();
  const today = todayLocal();
  const current = monthOf(today);
  const fromParam = params.get('from');
  const toParam = params.get('to');
  const [preset, setPreset] = useState<Preset>(fromParam || toParam ? 'custom' : 'this');
  const [from, setFrom] = useState(fromParam ?? monthRange(current).from);
  const [to, setTo] = useState(toParam ?? today);
  const [month, setMonth] = useState(current);
  const [pending, setPending] = useState<PendingExport | null>(null);
  const [error, setError] = useState<string | null>(null);

  const monthOptions = Array.from({ length: MONTHS_OFFERED }, (_, i) => {
    const m = addMonths(current, -i);
    return { value: m, label: monthName(m) };
  });

  const choosePreset = (next: Preset) => {
    setPreset(next);
    setError(null);
    if (next === 'custom') return;
    const range = presetRange(next, today);
    setFrom(range.from);
    setTo(range.to);
  };

  const csv = () => {
    setError(null);
    if (!isCalendarDate(from) || !isCalendarDate(to) || from > to) {
      setError('Choose a start date on or before the end date.');
      return;
    }
    setPending({
      what: `a CSV of transactions from ${formatDate(from)} to ${formatDate(to)}`,
      name: `transactions-${from}-to-${to}.csv`,
      mimeType: 'text/csv',
      build: async () =>
        (await import('./export/csv-export')).transactionsCsv(
          await services.reports.transactionsFor(from, to),
        ),
    });
  };
  const report = (kind: 'pdf' | 'xlsx') => {
    setError(null);
    if (!isBudgetMonth(month) || month > current) {
      setError('Choose a month up to this one.');
      return;
    }
    setPending(reportExports(month, today, services)[kind]);
  };

  return (
    <div className="grid gap-4 pb-8">
      <Banner tone="warn">
        Exported files are not encrypted. They are made on this phone and go only where you send them.
      </Banner>
      {error ? (
        <Banner tone="error" live>
          {error}
        </Banner>
      ) : null}

      <Card title="Monthly report">
        <PickerField
          label="Month"
          searchable={false}
          options={monthOptions}
          value={month}
          onChange={setMonth}
        />
        <div className="grid grid-cols-2 gap-2">
          <Button
            icon={<FileText className="size-4" aria-hidden="true" />}
            onClick={() => {
              report('pdf');
            }}
          >
            PDF
          </Button>
          <Button
            variant="secondary"
            icon={<FileSpreadsheet className="size-4" aria-hidden="true" />}
            onClick={() => {
              report('xlsx');
            }}
          >
            Excel
          </Button>
        </div>
      </Card>

      <Card title="Transactions CSV">
        <div role="radiogroup" aria-label="Date range" className="flex flex-wrap gap-2">
          {PRESETS.map((p) => (
            <button
              key={p.value}
              type="button"
              role="radio"
              aria-checked={preset === p.value}
              onClick={() => {
                choosePreset(p.value);
              }}
              className={cn(
                'min-h-[var(--control-h-compact)] rounded-pill px-4 text-sm font-medium transition-colors duration-[var(--dur-short)]',
                'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
                preset === p.value
                  ? 'bg-accent-tint text-accent-text'
                  : 'bg-paper-3 text-ink-2 hover:bg-rule',
              )}
            >
              {p.label}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <TextField
            label="From"
            type="date"
            value={from}
            max={to}
            onChange={(e) => {
              setPreset('custom');
              setFrom(e.target.value);
            }}
          />
          <TextField
            label="To"
            type="date"
            value={to}
            min={from}
            onChange={(e) => {
              setPreset('custom');
              setTo(e.target.value);
            }}
          />
        </div>
        <Button className="w-full" icon={<Sheet className="size-4" aria-hidden="true" />} onClick={csv}>
          Export CSV
        </Button>
      </Card>

      <ExportConfirm
        pending={pending}
        onClose={() => {
          setPending(null);
        }}
      />
    </div>
  );
}
