import { FileSpreadsheet, FileText, Sheet } from 'lucide-react';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { useFinance } from '@/app/data/finance-context';
import { Banner } from '@/components/common/Banner';
import { Button } from '@/components/common/Button';
import { SectionHeader } from '@/components/common/SectionHeader';
import { TextField } from '@/components/forms/TextField';
import { isBudgetMonth, monthName, monthOf, monthRange } from '@/domain/budgets/budget';
import { isCalendarDate } from '@/domain/recurring/schedule';
import { formatDate, todayLocal } from '@/utils/dates';
import { ExportConfirm, type PendingExport } from './ExportConfirm';
import { reportExports } from './export/report-exports';

/** Exports (MASTER_REQUIREMENTS §15): made on the phone, each after an explicit confirmation. */
export function ExportScreen() {
  const { services } = useFinance();
  const [params] = useSearchParams();
  const today = todayLocal();
  const current = monthOf(today);
  const [from, setFrom] = useState(params.get('from') ?? monthRange(current).from);
  const [to, setTo] = useState(params.get('to') ?? today);
  const [month, setMonth] = useState(current);
  const [pending, setPending] = useState<PendingExport | null>(null);
  const [error, setError] = useState<string | null>(null);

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
    const ex = reportExports(month, today, services);
    setPending(ex[kind]);
  };

  return (
    <div className="grid gap-8 pb-8">
      <Banner tone="warn">
        Exported files are not encrypted. They are made on this phone and go only where you send them.
      </Banner>
      {error ? (
        <Banner tone="error" live>
          {error}
        </Banner>
      ) : null}
      <section aria-labelledby="ex-report" className="grid gap-2">
        <SectionHeader title="Monthly report" id="ex-report" />
        <TextField
          label="Month"
          type="month"
          value={month}
          max={current}
          onChange={(e) => {
            setMonth(e.target.value);
          }}
          help={isBudgetMonth(month) ? monthName(month) : undefined}
        />
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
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
      </section>
      <section aria-labelledby="ex-csv" className="grid gap-2">
        <SectionHeader title="Transactions as CSV" id="ex-csv" />
        <div className="grid grid-cols-2 gap-3">
          <TextField
            label="From"
            type="date"
            value={from}
            max={to}
            onChange={(e) => {
              setFrom(e.target.value);
            }}
          />
          <TextField
            label="To"
            type="date"
            value={to}
            min={from}
            onChange={(e) => {
              setTo(e.target.value);
            }}
          />
        </div>
        <Button
          variant="secondary"
          className="justify-self-start"
          icon={<Sheet className="size-4" aria-hidden="true" />}
          onClick={csv}
        >
          Export CSV
        </Button>
      </section>
      <ExportConfirm
        pending={pending}
        onClose={() => {
          setPending(null);
        }}
      />
    </div>
  );
}
