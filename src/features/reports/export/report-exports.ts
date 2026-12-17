import { monthName, monthRange } from '@/domain/budgets/budget';
import type { FinanceServices } from '@/app/data/finance-context';
import type { PendingExport } from '../ExportConfirm';

/**
 * The PDF, Excel and CSV exports of a month's report (CSV: the month's transactions, up to today for
 * the current month). The libraries load only when an export is made.
 */
export function reportExports(
  month: string,
  today: string,
  services: FinanceServices,
): Record<'pdf' | 'xlsx' | 'csv', PendingExport> {
  const report = () => services.reports.monthReport(month, today);
  return {
    pdf: {
      what: `the ${monthName(month)} report as a PDF`,
      name: `report-${month}.pdf`,
      mimeType: 'application/pdf',
      build: async () => (await import('./pdf-export')).monthReportPdf(await report(), today),
    },
    xlsx: {
      what: `the ${monthName(month)} report as an Excel workbook`,
      name: `report-${month}.xlsx`,
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      build: async () => {
        const r = await report();
        const tx = await services.reports.transactionsFor(`${month}-01`, r.asOf);
        return (await import('./xlsx-export')).monthReportXlsx(r, tx);
      },
    },
    csv: {
      what: `the ${monthName(month)} transactions as a CSV file`,
      name: `transactions-${month}.csv`,
      mimeType: 'text/csv',
      build: async () => {
        const { to } = monthRange(month);
        const last = to < today ? to : today;
        return (await import('./csv-export')).transactionsCsv(
          await services.reports.transactionsFor(`${month}-01`, last),
        );
      },
    },
  };
}
