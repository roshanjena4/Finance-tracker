import { rupeesNumber } from '@/domain/reporting/csv';
import type { MonthReport } from '@/services/report-service';
import type { TransactionRecord } from '@/services/transaction-service';
import type { Cell } from 'write-excel-file/universal';
import { reportTables, transactionColumns, transactionRow } from './rows';

const MONEY = '#,##,##0.00';

/** The monthly report as an Excel workbook: a Report sheet and a Transactions sheet. Built on the phone. */
export async function monthReportXlsx(
  report: MonthReport,
  transactions: readonly TransactionRecord[],
): Promise<Uint8Array> {
  const { default: writeXlsxFile } = await import('write-excel-file/universal');
  const money = (paise: number): Cell => ({ value: rupeesNumber(paise), type: Number, format: MONEY });
  const text = (v: string | null): Cell => (v === null || v === '' ? null : { value: v, type: String });
  const bold = (v: string): Cell => ({ value: v, type: String, fontWeight: 'bold' });

  const reportRows: Cell[][] = [[bold(`Monthly report ${report.month}`)], []];
  for (const table of reportTables(report)) {
    reportRows.push([bold(table.title)]);
    reportRows.push(table.columns.map(bold));
    for (const row of table.rows)
      reportRows.push(row.map((cell) => (typeof cell === 'number' ? money(cell) : text(cell))));
    reportRows.push([]);
  }
  const txRows: Cell[][] = [
    transactionColumns().map(bold),
    ...transactions.map((t) =>
      transactionRow(t).map((cell, i) =>
        i === 7 && typeof cell === 'number' ? money(cell) : text(cell === null ? null : String(cell)),
      ),
    ),
  ];
  const file = writeXlsxFile([
    {
      data: reportRows,
      sheet: 'Report',
      columns: [{ width: 36 }, { width: 18 }, { width: 18 }, { width: 18 }, { width: 18 }, { width: 18 }],
    },
    {
      data: txRows,
      sheet: 'Transactions',
      columns: [
        { width: 12 },
        { width: 14 },
        { width: 30 },
        { width: 24 },
        { width: 20 },
        { width: 20 },
        { width: 16 },
        { width: 14 },
        { width: 24 },
        { width: 18 },
        { width: 24 },
      ],
    },
  ]);
  return new Uint8Array(await file.toArrayBuffer());
}
