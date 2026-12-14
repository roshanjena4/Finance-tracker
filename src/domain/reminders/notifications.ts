import dayjs from 'dayjs';
import type { LedgerDate } from '@/domain/accounting/types';
import { occurrenceDate, type Frequency } from '@/domain/recurring/schedule';

export type ReminderRepeat = 'none' | 'weekly' | 'monthly' | 'yearly';
export const REMINDER_REPEATS: readonly ReminderRepeat[] = ['none', 'weekly', 'monthly', 'yearly'];
export const MAX_DAYS_BEFORE = 30;

export interface NotificationPreferences {
  /** Turned on by the person; Android also needs its permission. */
  enabled: boolean;
  cardDue: boolean;
  /** Days before a card's due date for the early reminder (0 = only on the day). */
  cardDaysBefore: number;
  recurring: boolean;
  budgets: boolean;
  reminders: boolean;
}

export const DEFAULT_PREFERENCES: NotificationPreferences = {
  enabled: false,
  cardDue: true,
  cardDaysBefore: 3,
  recurring: true,
  budgets: true,
  reminders: true,
};

export function isDaysBefore(value: number): boolean {
  return Number.isInteger(value) && value >= 0 && value <= MAX_DAYS_BEFORE;
}

/** Reads stored preferences, falling back to the defaults for anything missing or invalid. */
export function parsePreferences(stored: string | null): NotificationPreferences {
  if (!stored) return DEFAULT_PREFERENCES;
  try {
    const value: unknown = JSON.parse(stored);
    if (typeof value !== 'object' || value === null) return DEFAULT_PREFERENCES;
    const v = value as Record<string, unknown>;
    const flag = (key: keyof NotificationPreferences) =>
      typeof v[key] === 'boolean' ? v[key] : (DEFAULT_PREFERENCES[key] as boolean);
    const days =
      typeof v.cardDaysBefore === 'number' && isDaysBefore(v.cardDaysBefore) ? v.cardDaysBefore : 3;
    return {
      enabled: flag('enabled'),
      cardDue: flag('cardDue'),
      cardDaysBefore: days,
      recurring: flag('recurring'),
      budgets: flag('budgets'),
      reminders: flag('reminders'),
    };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

export interface ReminderOccurrenceInput {
  dueDate: LedgerDate;
  repeat: ReminderRepeat;
}

/** The reminder's occurrence `index` (0 is its due date), counted from the due date. */
export function reminderOccurrence(reminder: ReminderOccurrenceInput, index: number): LedgerDate {
  if (reminder.repeat === 'none') return reminder.dueDate;
  const frequency: Frequency = reminder.repeat;
  return occurrenceDate({ frequency, every: 1, startDate: reminder.dueDate, endDate: null }, index);
}

/** The next due date after marking a repeating reminder done; null for a one-off. */
export function nextReminderDate(reminder: ReminderOccurrenceInput): LedgerDate | null {
  return reminder.repeat === 'none' ? null : reminderOccurrence(reminder, 1);
}

/**
 * A notification to show at 9:00 on `date`. Text is always generic: never an amount, a name,
 * an account or a merchant (MASTER_REQUIREMENTS §18: no sensitive financial data in notifications).
 */
export interface PlannedNotification {
  date: LedgerDate;
  title: string;
  body: string;
}

export interface PlanInput {
  today: LedgerDate;
  /** How far ahead to schedule, in days. */
  horizonDays?: number;
  preferences: NotificationPreferences;
  /** Due dates of card bills still owed. */
  cardDueDates: LedgerDate[];
  /** The next due date of each enabled recurring rule. */
  recurringDates: LedgerDate[];
  reminders: (ReminderOccurrenceInput & { daysBefore: number })[];
}

function inDays(n: number): string {
  return n === 1 ? 'tomorrow' : `in ${String(n)} days`;
}

/** Every notification to schedule from today, sorted by date, at most one per kind and date. */
export function planNotifications(input: PlanInput): PlannedNotification[] {
  const { today, preferences: p } = input;
  if (!p.enabled) return [];
  const until = dayjs(today)
    .add(input.horizonDays ?? 60, 'day')
    .format('YYYY-MM-DD');
  const byKey = new Map<string, PlannedNotification>();
  const add = (date: LedgerDate, kind: string, title: string, body: string) => {
    if (date < today || date > until) return;
    const key = `${kind}|${date}`;
    if (!byKey.has(key)) byKey.set(key, { date, title, body });
  };
  const before = (date: LedgerDate, days: number) => dayjs(date).subtract(days, 'day').format('YYYY-MM-DD');

  if (p.cardDue) {
    for (const due of input.cardDueDates) {
      if (p.cardDaysBefore > 0)
        add(
          before(due, p.cardDaysBefore),
          'card-early',
          'Card payment due',
          `A card payment is due ${inDays(p.cardDaysBefore)}.`,
        );
      add(due, 'card', 'Card payment due', 'A card payment is due today.');
    }
  }
  if (p.recurring) {
    for (const date of input.recurringDates)
      add(
        date,
        'recurring',
        'Recurring entry to review',
        'A recurring entry is due today. Open the app to review it.',
      );
  }
  if (p.reminders) {
    for (const r of input.reminders) {
      for (let i = 0; i < 400; i += 1) {
        const due = reminderOccurrence(r, i);
        if (due > until) break;
        if (r.daysBefore > 0)
          add(
            before(due, r.daysBefore),
            'reminder-early',
            'Reminder',
            `You have a reminder ${inDays(r.daysBefore)}.`,
          );
        add(due, 'reminder', 'Reminder', 'You have a reminder today.');
        if (r.repeat === 'none') break;
      }
    }
  }
  return [...byKey.values()].sort((a, b) =>
    a.date < b.date ? -1 : a.date > b.date ? 1 : a.title.localeCompare(b.title),
  );
}

export const BUDGET_NOTIFICATION = {
  warning: { title: 'Budget warning', body: 'A budget has reached its warning level.' },
  exceeded: { title: 'Budget exceeded', body: 'A budget has been exceeded this month.' },
} as const;
