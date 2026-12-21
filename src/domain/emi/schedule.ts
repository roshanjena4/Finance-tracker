import dayjs from 'dayjs';
import type { LedgerDate } from '@/domain/accounting/types';

/**
 * EMI rules that need no database (owner's request, December 2026; docs/ACCOUNTING_CONVENTIONS.md
 * §4i). Money is whole paise; nothing here uses floating point for amounts.
 */

export type EmiType = 'bank_loan' | 'merchant';
export const EMI_TYPES: readonly EmiType[] = ['bank_loan', 'merchant'];

export type InstalmentStatus = 'pending' | 'paid' | 'bounced' | 'replaced' | 'cancelled';
export type PlanStatus = 'active' | 'completed' | 'closed_early';

/** How an instalment reads today. */
export type InstalmentState =
  'upcoming' | 'due_today' | 'overdue' | 'paid' | 'bounced' | 'replaced' | 'cancelled';

export const REMINDER_DAY_CHOICES: readonly number[] = [1, 2, 3, 5, 7, 10];

/**
 * The payment date in a month: the pay day, or the month's last day when the month is shorter
 * (31 → 28 or 29 in February, then 31 again in March).
 */
export function dueDateInMonth(year: number, monthIndex: number, payDay: number): LedgerDate {
  const first = dayjs(new Date(year, monthIndex, 1));
  const day = Math.min(payDay, first.daysInMonth());
  return first.date(day).format('YYYY-MM-DD');
}

/** The due date `offset` months after `from`'s month, on the pay day. */
export function dueDateAfter(from: LedgerDate, payDay: number, offset: number): LedgerDate {
  const start = dayjs(from).startOf('month').add(offset, 'month');
  return dueDateInMonth(start.year(), start.month(), payDay);
}

export interface ScheduledInstalment {
  number: number;
  dueDate: LedgerDate;
  amount: number;
}

/**
 * Monthly instalments from the first due date. The first is on `firstDue` itself; later ones fall
 * on the pay day of each following month. Numbering starts at `firstNumber`.
 */
export function buildSchedule(input: {
  firstDue: LedgerDate;
  payDay: number;
  count: number;
  amount: number;
  firstNumber?: number;
}): ScheduledInstalment[] {
  const start = input.firstNumber ?? 1;
  return Array.from({ length: input.count }, (_, i) => ({
    number: start + i,
    dueDate: i === 0 ? input.firstDue : dueDateAfter(input.firstDue, input.payDay, i),
    amount: input.amount,
  }));
}

export interface EmiFigures {
  financed: number;
  /** EMI × instalments. */
  totalEmi: number;
  /** Down payment + total EMI (+ processing fee and other charges when given). */
  totalCost: number;
  /** Total EMI − financed amount: the interest and charges inside the instalments. */
  difference: number;
  /** Things that do not add up, for the person to check. Never blocks saving. */
  warnings: string[];
}

/**
 * The figures shown while creating a plan. The person's EMI and tenure are kept exactly as
 * entered: lenders' terms often differ from any formula, so mismatches are warnings only.
 */
export function emiFigures(input: {
  price: number;
  downPayment: number;
  emi: number;
  tenure: number;
  totalInterest?: number | null;
  processingFee?: number | null;
  otherCharges?: number | null;
  annualRateBps?: number | null;
  format: (paise: number) => string;
}): EmiFigures {
  const financed = input.price - input.downPayment;
  const totalEmi = input.emi * input.tenure;
  const charges = (input.processingFee ?? 0) + (input.otherCharges ?? 0);
  const difference = totalEmi - financed;
  const warnings: string[] = [];
  if (totalEmi < financed)
    warnings.push(
      `The instalments add up to ${input.format(totalEmi)}, less than the ${input.format(financed)} financed.`,
    );
  if (input.totalInterest != null && input.totalInterest !== difference)
    warnings.push(
      `The interest you entered (${input.format(input.totalInterest)}) is not the difference between the instalments and the amount financed (${input.format(difference)}).`,
    );
  if ((input.annualRateBps ?? 0) === 0 && input.totalInterest == null && difference > 0)
    warnings.push(
      `This says no interest, but the instalments are ${input.format(difference)} more than the amount financed.`,
    );
  return { financed, totalEmi, totalCost: input.downPayment + totalEmi + charges, difference, warnings };
}

/** How an instalment reads on a date. */
export function instalmentState(
  i: { status: InstalmentStatus; dueDate: LedgerDate },
  today: LedgerDate,
): InstalmentState {
  if (i.status !== 'pending') return i.status;
  if (i.dueDate < today) return 'overdue';
  if (i.dueDate === today) return 'due_today';
  return 'upcoming';
}

export const INSTALMENT_STATE_LABEL: Record<InstalmentState, string> = {
  upcoming: 'Upcoming',
  due_today: 'Due today',
  overdue: 'Overdue',
  paid: 'Paid',
  bounced: 'Bounced',
  replaced: 'Replaced by a revised schedule',
  cancelled: 'Closed early',
};

/** Parses "1,3,7" into sorted unique reminder days from REMINDER_DAY_CHOICES. */
export function parseReminderDays(stored: string): number[] {
  return [
    ...new Set(
      stored
        .split(',')
        .map((s) => Number(s.trim()))
        .filter((n) => REMINDER_DAY_CHOICES.includes(n)),
    ),
  ].sort((a, b) => a - b);
}

export function isReminderTime(value: string): boolean {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value);
  return m !== null;
}
