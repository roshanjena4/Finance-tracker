import dayjs from 'dayjs';
import type { LedgerDate } from '@/domain/accounting/types';
import type { Paise } from '@/domain/money/money';

/** A budget month, "YYYY-MM". */
export type BudgetMonth = string;

export const DEFAULT_WARNING_PERCENT = 80;

export function isBudgetMonth(value: string): value is BudgetMonth {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

export function monthOf(date: LedgerDate): BudgetMonth {
  return date.slice(0, 7);
}

export function monthRange(month: BudgetMonth): { from: LedgerDate; to: LedgerDate } {
  const start = dayjs(`${month}-01`);
  return { from: start.format('YYYY-MM-DD'), to: start.endOf('month').format('YYYY-MM-DD') };
}

export function addMonths(month: BudgetMonth, n: number): BudgetMonth {
  return dayjs(`${month}-01`).add(n, 'month').format('YYYY-MM');
}

/** "December 2026" */
export function monthName(month: BudgetMonth): string {
  return dayjs(`${month}-01`).format('MMMM YYYY');
}

export type BudgetLevel = 'ok' | 'warning' | 'exceeded';

export interface BudgetStatus {
  budget: Paise;
  spent: Paise;
  /** Negative when over budget. */
  remaining: Paise;
  /** Whole percent consumed, rounded down (can exceed 100). */
  percent: number;
  level: BudgetLevel;
}

/**
 * Where spending stands against a budget (MASTER_REQUIREMENTS §9). The warning level starts at the
 * budget's warning percentage; exceeded means strictly more than the budget was spent.
 */
export function budgetStatus(budget: Paise, spent: Paise, warningPercent: number): BudgetStatus {
  const percent = budget > 0 ? Math.floor((Math.max(0, spent) * 100) / budget) : 0;
  const level: BudgetLevel =
    spent > budget ? 'exceeded' : spent * 100 >= budget * warningPercent ? 'warning' : 'ok';
  return { budget, spent, remaining: budget - spent, percent, level };
}

export function isWarningPercent(value: number): boolean {
  return Number.isInteger(value) && value >= 1 && value <= 100;
}
