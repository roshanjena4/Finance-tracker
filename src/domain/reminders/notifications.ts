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
  /** EMI plans; each plan also has its own reminder settings. */
  emi: boolean;
}

export const DEFAULT_PREFERENCES: NotificationPreferences = {
  enabled: false,
  cardDue: true,
  cardDaysBefore: 3,
  recurring: true,
  budgets: true,
  reminders: true,
  emi: true,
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
      emi: flag('emi'),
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
 * A notification to show at 9:00 on `date`, in full: names and amounts are shown (owner's
 * decision, December 2026, replacing MASTER_REQUIREMENTS §18's generic text). `to` is the screen a
 * tap opens.
 */
export interface PlannedNotification {
  date: LedgerDate;
  /** "HH:MM" local time; 9:00 when not given. */
  time?: string;
  title: string;
  body: string;
  to: string;
}

/** A card bill still owed. */
export interface CardBillInput {
  cardId: number;
  name: string;
  dueDate: LedgerDate;
  /** What is left to pay, in paise. */
  amount: number;
}

/** A recurring entry that will be created on `date` for the person to review. */
export interface RecurringInput {
  ruleId: number;
  name: string;
  date: LedgerDate;
  amount: number;
}

export interface ReminderInput extends ReminderOccurrenceInput {
  id: number;
  title: string;
  notes: string | null;
  daysBefore: number;
}

export interface PlanInput {
  today: LedgerDate;
  /** How far ahead to schedule, in days. */
  horizonDays?: number;
  preferences: NotificationPreferences;
  cardBills: CardBillInput[];
  recurring: RecurringInput[];
  reminders: ReminderInput[];
  /** Formats paise as rupees for the text ("₹12,000.00"). */
  formatAmount: (paise: number) => string;
  /** Formats a date for the text ("20 Dec 2026"). */
  formatDay: (date: LedgerDate) => string;
}

function inDays(n: number): string {
  return n === 1 ? 'tomorrow' : `in ${String(n)} days`;
}

/** Every notification to schedule from today, sorted by date; one per item and date. */
export function planNotifications(input: PlanInput): PlannedNotification[] {
  const { today, preferences: p, formatAmount: money, formatDay: day } = input;
  if (!p.enabled) return [];
  const until = dayjs(today)
    .add(input.horizonDays ?? 60, 'day')
    .format('YYYY-MM-DD');
  const byKey = new Map<string, PlannedNotification>();
  const add = (key: string, n: PlannedNotification) => {
    if (n.date < today || n.date > until) return;
    if (!byKey.has(`${key}|${n.date}`)) byKey.set(`${key}|${n.date}`, n);
  };
  const before = (date: LedgerDate, days: number) => dayjs(date).subtract(days, 'day').format('YYYY-MM-DD');

  if (p.cardDue) {
    for (const bill of input.cardBills) {
      const to = `/cards/${String(bill.cardId)}`;
      if (p.cardDaysBefore > 0)
        add(`card-early-${String(bill.cardId)}`, {
          date: before(bill.dueDate, p.cardDaysBefore),
          title: `${bill.name} bill due ${inDays(p.cardDaysBefore)}`,
          body: `${money(bill.amount)} to pay by ${day(bill.dueDate)}.`,
          to,
        });
      add(`card-${String(bill.cardId)}`, {
        date: bill.dueDate,
        title: `${bill.name} bill due today`,
        body: `${money(bill.amount)} to pay today.`,
        to,
      });
    }
  }
  if (p.recurring) {
    for (const r of input.recurring)
      add(`recurring-${String(r.ruleId)}`, {
        date: r.date,
        title: `${r.name}: ${money(r.amount)} to review`,
        body: 'Due today. Tap to confirm, edit or skip it.',
        to: '/transactions/pending',
      });
  }
  if (p.reminders) {
    for (const r of input.reminders) {
      const to = `/settings/reminders/${String(r.id)}`;
      const notes = r.notes ? ` ${r.notes}` : '';
      for (let i = 0; i < 400; i += 1) {
        const due = reminderOccurrence(r, i);
        if (due > until) break;
        if (r.daysBefore > 0)
          add(`reminder-early-${String(r.id)}`, {
            date: before(due, r.daysBefore),
            title: r.title,
            body: `Due ${inDays(r.daysBefore)}, ${day(due)}.${notes}`,
            to,
          });
        add(`reminder-${String(r.id)}`, { date: due, title: r.title, body: `Due today.${notes}`, to });
        if (r.repeat === 'none') break;
      }
    }
  }
  return [...byKey.values()].sort((a, b) =>
    a.date < b.date ? -1 : a.date > b.date ? 1 : a.title.localeCompare(b.title),
  );
}

/** The notification for a budget that reached its warning level or was exceeded, in full. */
export function budgetNotification(
  line: { name: string; spent: number; budget: number; percent: number; level: 'warning' | 'exceeded' },
  money: (paise: number) => string,
): { title: string; body: string; to: string } {
  return line.level === 'exceeded'
    ? {
        title: `${line.name} budget exceeded`,
        body: `${money(line.spent)} spent of ${money(line.budget)}, over by ${money(line.spent - line.budget)}.`,
        to: '/reports/budgets',
      }
    : {
        title: `${line.name} budget at ${String(line.percent)}%`,
        body: `${money(line.spent)} spent of ${money(line.budget)}; ${money(line.budget - line.spent)} left.`,
        to: '/reports/budgets',
      };
}
