import dayjs from 'dayjs';
import type { LedgerDate } from '@/domain/accounting/types';

export type Frequency = 'daily' | 'weekly' | 'monthly' | 'yearly';
export const FREQUENCIES: readonly Frequency[] = ['daily', 'weekly', 'monthly', 'yearly'];

export interface Schedule {
  frequency: Frequency;
  /** Every 1, 2, 3 … units. */
  every: number;
  startDate: LedgerDate;
  endDate: LedgerDate | null;
}

export const MAX_EVERY = 99;

const UNIT: Record<Frequency, 'day' | 'week' | 'month' | 'year'> = {
  daily: 'day',
  weekly: 'week',
  monthly: 'month',
  yearly: 'year',
};

/**
 * The date of occurrence `index` (0 is the start date). Each date is counted from the start, never
 * from the previous one, so a rule starting on the 31st falls on 28 Feb, then 31 Mar again; and a
 * 29 Feb start falls on 28 Feb in other years.
 */
export function occurrenceDate(schedule: Schedule, index: number): LedgerDate {
  return dayjs(schedule.startDate)
    .add(index * schedule.every, UNIT[schedule.frequency])
    .format('YYYY-MM-DD');
}

/**
 * Occurrences from `fromIndex` that are due on or before `today` and not after the end date, at most
 * `limit` of them. `next` is the first index not returned, to be stored as the rule's cursor.
 */
export function dueOccurrences(
  schedule: Schedule,
  fromIndex: number,
  today: LedgerDate,
  limit = 500,
): { dates: LedgerDate[]; next: number } {
  const dates: LedgerDate[] = [];
  let index = fromIndex;
  while (dates.length < limit) {
    const date = occurrenceDate(schedule, index);
    if (date > today || (schedule.endDate !== null && date > schedule.endDate)) break;
    dates.push(date);
    index += 1;
  }
  return { dates, next: index };
}

/** The index of the first occurrence on or after `from` (ignores the end date). */
export function firstIndexOnOrAfter(schedule: Schedule, from: LedgerDate): number {
  if (schedule.startDate >= from) return 0;
  // Estimate the index, then step forward to the exact one.
  const span = dayjs(from).diff(dayjs(schedule.startDate), UNIT[schedule.frequency]);
  let index = Math.max(0, Math.floor(span / schedule.every) - 1);
  while (occurrenceDate(schedule, index) < from) index += 1;
  return index;
}

/** The next occurrence on or after `from`, or null when the rule has ended. */
export function nextOccurrenceOnOrAfter(schedule: Schedule, from: LedgerDate): LedgerDate | null {
  const date = occurrenceDate(schedule, firstIndexOnOrAfter(schedule, from));
  return schedule.endDate !== null && date > schedule.endDate ? null : date;
}

/** Occurrence dates from index `fromIndex` up to `until` (and the end date), at most `limit`. */
export function occurrencesUntil(
  schedule: Schedule,
  fromIndex: number,
  until: LedgerDate,
  limit = 100,
): LedgerDate[] {
  return dueOccurrences(schedule, fromIndex, until, limit).dates;
}

/** A real YYYY-MM-DD date (rejects 2026-02-30). */
export function isCalendarDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && dayjs(value).format('YYYY-MM-DD') === value;
}

export type ScheduleProblem = 'every' | 'start' | 'end-before-start';

export function findScheduleProblem(schedule: Schedule): ScheduleProblem | null {
  if (!Number.isInteger(schedule.every) || schedule.every < 1 || schedule.every > MAX_EVERY) return 'every';
  if (!isCalendarDate(schedule.startDate)) return 'start';
  if (schedule.endDate !== null && schedule.endDate < schedule.startDate) return 'end-before-start';
  return null;
}

/** "Every month", "Every 2 weeks", "Every year". */
export function describeSchedule(schedule: Pick<Schedule, 'frequency' | 'every'>): string {
  const unit = UNIT[schedule.frequency];
  return schedule.every === 1 ? `Every ${unit}` : `Every ${String(schedule.every)} ${unit}s`;
}
