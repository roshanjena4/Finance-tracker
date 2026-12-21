import { planEmiNotifications, type EmiNotificationPlan } from './notifications';

const money = (p: number) => `₹${String(p / 100)}`;
const day = (d: string) => d;

const plan = (over: Partial<EmiNotificationPlan> = {}): EmiNotificationPlan => ({
  planId: 7,
  name: 'Phone',
  sourceName: 'SBI',
  sourceKind: 'bank',
  reminderDays: [1, 3],
  time: '08:30',
  overdueDaily: true,
  available: 10_000_000,
  tenure: 10,
  unpaid: [{ id: 1, number: 4, dueDate: '2027-01-10', amount: 500_000, bounced: false }],
  ...over,
});

const run = (plans: EmiNotificationPlan[], today = '2027-01-01') =>
  planEmiNotifications({ today, plans, formatAmount: money, formatDay: day });

describe('EMI notifications', () => {
  it('reminds on each chosen day before, and on the day, at the plan’s time', () => {
    const list = run([plan()]);
    expect(list.map((n) => [n.date, n.title])).toEqual([
      ['2027-01-07', 'Phone EMI due in 3 days'],
      ['2027-01-09', 'Phone EMI due tomorrow'],
      ['2027-01-10', 'Phone EMI due today'],
    ]);
    expect(list.every((n) => n.time === '08:30' && n.to === '/emi/7')).toBe(true);
    expect(list[0]?.body).toBe('₹5000, instalment 4 of 10, due 2027-01-10 from SBI.');
  });

  it('reminds daily while overdue, or not at all when turned off', () => {
    const overdue = plan({
      unpaid: [{ id: 1, number: 4, dueDate: '2026-12-28', amount: 500_000, bounced: true }],
    });
    const list = run([overdue]);
    expect(list).toHaveLength(15);
    expect(list[0]).toMatchObject({ date: '2027-01-01', title: 'Phone EMI bounced and still unpaid' });
    expect(run([{ ...overdue, overdueDaily: false }])).toHaveLength(0);
  });

  it('warns once when the recorded balance can’t cover the next instalment, saying it is the app’s figure', () => {
    const list = run([plan({ available: 300_000 })]);
    const warning = list.find((n) => n.title.startsWith('Not enough'));
    expect(warning).toMatchObject({ date: '2027-01-07', title: 'Not enough recorded in SBI for Phone EMI' });
    expect(warning?.body).toContain('₹2000 short');
    expect(warning?.body).toContain('may differ');
    const card = run([plan({ available: 0, sourceKind: 'credit_card', sourceName: 'Card' })]);
    expect(card.find((n) => n.title.startsWith('Not enough'))?.title).toBe(
      'Not enough credit on Card for Phone EMI',
    );
  });

  it('schedules nothing for paid instalments: a plan with none unpaid is silent', () => {
    expect(run([plan({ unpaid: [] })])).toEqual([]);
  });
});
