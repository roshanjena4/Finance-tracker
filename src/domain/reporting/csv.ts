import type { Paise } from '@/domain/money/money';

export type CsvCell = string | number | null;

/**
 * One CSV field (RFC 4180). Text that a spreadsheet would run as a formula (starting with
 * = + - @, tab or carriage return) is prefixed with an apostrophe, so an exported merchant name or
 * note can never execute in Excel or Sheets.
 */
export function csvField(value: CsvCell): string {
  if (value === null) return '';
  if (typeof value === 'number') return String(value);
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** Rows to CSV text with CRLF line ends and a UTF-8 byte order mark, so Excel reads ₹ and names correctly. */
export function toCsv(rows: readonly (readonly CsvCell[])[]): string {
  return `\uFEFF${rows.map((r) => r.map(csvField).join(',')).join('\r\n')}\r\n`;
}

/** Paise as plain rupees with two decimals and no grouping ("−" as an ASCII minus): 123456 → "1234.56". */
export function plainRupees(paise: Paise): string {
  const sign = paise < 0 ? '-' : '';
  const abs = Math.abs(paise);
  return `${sign}${String(Math.trunc(abs / 100))}.${String(abs % 100).padStart(2, '0')}`;
}

/** Paise as a rupee number for spreadsheets (exact for every amount the app allows). */
export function rupeesNumber(paise: Paise): number {
  return Number(plainRupees(paise));
}
