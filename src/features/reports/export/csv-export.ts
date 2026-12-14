import { plainRupees, toCsv } from '@/domain/reporting/csv';
import type { TransactionRecord } from '@/services/transaction-service';
import { transactionColumns, transactionRow } from './rows';

/** Transactions as CSV (MASTER_REQUIREMENTS §15). Amounts are plain rupees with two decimals. */
export function transactionsCsv(records: readonly TransactionRecord[]): Uint8Array {
  const rows = records.map((t) =>
    transactionRow(t).map((cell, i) => (i === 7 && typeof cell === 'number' ? plainRupees(cell) : cell)),
  );
  return new TextEncoder().encode(toCsv([transactionColumns(), ...rows]));
}
