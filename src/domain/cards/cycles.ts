import dayjs from 'dayjs';
import type { LedgerDate } from '@/domain/accounting/types';

/** The date in a month for a day number, moved back to the month's last day if needed (31 → 30 Nov). */
export function dayInMonth(year: number, month0: number, day: number): LedgerDate {
  const lastDay = dayjs(new Date(year, month0, 1)).daysInMonth();
  return dayjs(new Date(year, month0, Math.min(day, lastDay))).format('YYYY-MM-DD');
}

/** The statement date in the same month as `date`. */
export function statementDateInMonthOf(date: LedgerDate, statementDay: number): LedgerDate {
  const d = dayjs(date);
  return dayInMonth(d.year(), d.month(), statementDay);
}

/** The statement date `n` months after the month of `date` (n may be 0). */
export function statementDateAfterMonths(date: LedgerDate, statementDay: number, n: number): LedgerDate {
  const d = dayjs(date).date(1).add(n, 'month');
  return dayInMonth(d.year(), d.month(), statementDay);
}

/** The first statement date on or after `date`. */
export function firstStatementOnOrAfter(date: LedgerDate, statementDay: number): LedgerDate {
  const same = statementDateInMonthOf(date, statementDay);
  return same >= date ? same : statementDateAfterMonths(date, statementDay, 1);
}

/** The payment due date for a statement: the first `dueDay` strictly after the statement date. */
export function dueDateFor(periodEnd: LedgerDate, dueDay: number): LedgerDate {
  const same = statementDateInMonthOf(periodEnd, dueDay);
  return same > periodEnd ? same : statementDateAfterMonths(periodEnd, dueDay, 1);
}

/**
 * Statement dates that have closed and are not yet recorded: after `lastEnd` (or from the card's
 * start), and strictly before `today` (a statement closes at the end of its statement day).
 */
export function closedStatementDates(input: {
  start: LedgerDate;
  statementDay: number;
  lastEnd: LedgerDate | null;
  today: LedgerDate;
}): LedgerDate[] {
  const out: LedgerDate[] = [];
  let next = input.lastEnd
    ? statementDateAfterMonths(input.lastEnd, input.statementDay, 1)
    : firstStatementOnOrAfter(input.start, input.statementDay);
  // A guard against a runaway loop if dates are ever corrupt: 50 years of statements.
  for (let i = 0; i < 600 && next < input.today; i += 1) {
    out.push(next);
    next = statementDateAfterMonths(next, input.statementDay, 1);
  }
  return out;
}

export function dayAfter(date: LedgerDate): LedgerDate {
  return dayjs(date).add(1, 'day').format('YYYY-MM-DD');
}
