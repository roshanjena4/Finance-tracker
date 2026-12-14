import { MAX_ABS_PAISE } from '@/domain/money/money';
import type { JournalDraft, JournalLine, LedgerDate } from './types';

export type JournalProblem =
  | 'too-few-lines'
  | 'zero-amount'
  | 'invalid-amount'
  | 'unbalanced'
  | 'invalid-date'
  | 'description-too-long'
  | 'memo-too-long';

export class JournalError extends Error {
  constructor(readonly problem: JournalProblem) {
    super(`The journal entry is not valid (${problem}).`);
    this.name = 'JournalError';
  }
}

export function isLedgerDate(value: string): value is LedgerDate {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  if (y === undefined || m === undefined || d === undefined) return false;
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

/** Sums signed paise exactly (BigInt), so no total can lose precision. */
export function sumLines(lines: readonly Pick<JournalLine, 'amount'>[]): bigint {
  return lines.reduce((total, line) => total + BigInt(line.amount), 0n);
}

/** Returns the first problem with a draft, or null when it can be posted. */
export function findJournalProblem(draft: JournalDraft): JournalProblem | null {
  if (!isLedgerDate(draft.date)) return 'invalid-date';
  if (draft.description !== undefined && draft.description.length > 500) return 'description-too-long';
  if (draft.lines.length < 2) return 'too-few-lines';
  for (const line of draft.lines) {
    if (!Number.isSafeInteger(line.amount) || Math.abs(line.amount) > MAX_ABS_PAISE) return 'invalid-amount';
    if (line.amount === 0) return 'zero-amount';
    if (line.memo !== undefined && line.memo.length > 200) return 'memo-too-long';
  }
  if (sumLines(draft.lines) !== 0n) return 'unbalanced';
  return null;
}

export function assertPostable(draft: JournalDraft): void {
  const problem = findJournalProblem(draft);
  if (problem) throw new JournalError(problem);
}

/** The lines that exactly cancel an entry: every amount negated, accounts unchanged. */
export function reversalLines(lines: readonly JournalLine[]): JournalLine[] {
  return lines.map((line) => ({ ...line, amount: -line.amount }));
}
