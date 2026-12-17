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
  cardBills: [],
  recurring: [],
  reminders: [],
  formatAmount: (paise) => `₹${String(paise / 100)}`,
  formatDay: (date) => date,
};

const bill = (dueDate: string, cardId = 7) => ({ cardId, name: 'SBI Gold', dueDate, amount: 1_200_000 });

describe('notification plan', () => {
  it('schedules nothing until notifications are turned on', () => {
    expect(
      planNotifications({ ...base, preferences: DEFAULT_PREFERENCES, cardBills: [bill('2026-12-20')] }),
    ).toEqual([]);
  });

  it('reminds before and on a card due date, naming the card and the amount, and opens the card', () => {
    expect(planNotifications({ ...base, cardBills: [bill('2026-12-20')] })).toEqual([
      {
        date: '2026-12-17',
        title: 'SBI Gold bill due in 3 days',
        body: '₹12000 to pay by 2026-12-20.',
        to: '/cards/7',
      },
      { date: '2026-12-20', title: 'SBI Gold bill due today', body: '₹12000 to pay today.', to: '/cards/7' },
    ]);
  });

  it('drops dates in the past and beyond the horizon; one notification per item and date', () => {
    const plan = planNotifications({
      ...base,
      preferences: { ...base.preferences, cardDaysBefore: 0 },
      cardBills: [bill('2026-12-15'), bill('2026-12-15'), bill('2026-12-15', 8), bill('2027-06-01')],
      recurring: [
        { ruleId: 3, name: 'Room rent', date: '2026-12-10', amount: 1_200_000 },
        { ruleId: 3, name: 'Room rent', date: '2026-12-31', amount: 1_200_000 },
      ],
    });
    expect(plan.map((n) => `${n.date} ${n.title} ${n.to}`)).toEqual([
      '2026-12-15 SBI Gold bill due today /cards/7',
      '2026-12-15 SBI Gold bill due today /cards/8',
      '2026-12-31 Room rent: ₹12000 to review /transactions/pending',
    ]);
  });

  it('repeats a reminder inside the horizon with its title and notes, and respects each kind switch', () => {
    const reminders = [
      {
        id: 4,
        title: 'Pay school fees',
        notes: 'Term 2',
        dueDate: '2026-12-20',
        repeat: 'monthly' as const,
        daysBefore: 0,
      },
    ];
    const plan = planNotifications({ ...base, reminders });
    expect(plan.map((n) => n.date)).toEqual(['2026-12-20', '2027-01-20']);
    expect(plan[0]).toEqual({
      date: '2026-12-20',
      title: 'Pay school fees',
      body: 'Due today. Term 2',
      to: '/settings/reminders/4',
    });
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
