import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PREFERENCES,
  nextReminderDate,
  parsePreferences,
  planNotifications,
  type PlanInput,
} from './notifications';

const base: PlanInput = {
  today: '2026-12-14',
  preferences: { ...DEFAULT_PREFERENCES, enabled: true },
  cardDueDates: [],
  recurringDates: [],
  reminders: [],
};

describe('notification plan', () => {
  it('schedules nothing until notifications are turned on', () => {
    expect(
      planNotifications({ ...base, preferences: DEFAULT_PREFERENCES, cardDueDates: ['2026-12-20'] }),
    ).toEqual([]);
  });

  it('reminds before and on a card due date, without amounts or names', () => {
    const plan = planNotifications({ ...base, cardDueDates: ['2026-12-20'] });
    expect(plan).toEqual([
      { date: '2026-12-17', title: 'Card payment due', body: 'A card payment is due in 3 days.' },
      { date: '2026-12-20', title: 'Card payment due', body: 'A card payment is due today.' },
    ]);
    for (const n of plan) expect(`${n.title} ${n.body}`).not.toMatch(/₹|\d{3,}/);
  });

  it('drops dates in the past and beyond the horizon, and merges same-day items', () => {
    const plan = planNotifications({
      ...base,
      cardDueDates: ['2026-12-15', '2026-12-15', '2027-06-01'],
      recurringDates: ['2026-12-10', '2026-12-31', '2026-12-31'],
    });
    expect(plan.map((n) => `${n.date} ${n.title}`)).toEqual([
      '2026-12-15 Card payment due',
      '2026-12-31 Recurring entry to review',
    ]);
  });

  it('repeats a reminder inside the horizon and respects each kind switch', () => {
    const reminders = [{ dueDate: '2026-12-20', repeat: 'monthly' as const, daysBefore: 0 }];
    expect(planNotifications({ ...base, reminders }).map((n) => n.date)).toEqual([
      '2026-12-20',
      '2027-01-20',
    ]);
    expect(
      planNotifications({ ...base, reminders, preferences: { ...base.preferences, reminders: false } }),
    ).toEqual([]);
  });

  it('works out the next date of a repeating reminder', () => {
    expect(nextReminderDate({ dueDate: '2026-01-31', repeat: 'monthly' })).toBe('2026-02-28');
    expect(nextReminderDate({ dueDate: '2026-12-20', repeat: 'none' })).toBeNull();
  });

  it('reads stored preferences defensively', () => {
    expect(parsePreferences(null)).toEqual(DEFAULT_PREFERENCES);
    expect(parsePreferences('not json')).toEqual(DEFAULT_PREFERENCES);
    expect(parsePreferences('{"enabled":true,"cardDaysBefore":99}')).toMatchObject({
      enabled: true,
      cardDaysBefore: 3,
    });
  });
});
