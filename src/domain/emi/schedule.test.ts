import {
  buildSchedule,
  dueDateAfter,
  emiFigures,
  instalmentState,
  parseReminderDays,
  isReminderTime,
} from './schedule';

const fmt = (p: number) => `₹${String(p / 100)}`;

describe('EMI schedule', () => {
  it('uses the last day of shorter months, then returns to the pay day', () => {
    expect(
      buildSchedule({ firstDue: '2027-01-31', payDay: 31, count: 4, amount: 500_000 }).map((i) => i.dueDate),
    ).toEqual(['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30']);
  });

  it('handles leap years', () => {
    expect(dueDateAfter('2028-01-30', 30, 1)).toBe('2028-02-29');
    expect(dueDateAfter('2027-01-29', 29, 1)).toBe('2027-02-28');
  });

  it('lets the first due date differ from the pay day, and numbers from where it is told', () => {
    const s = buildSchedule({ firstDue: '2027-01-20', payDay: 5, count: 3, amount: 100, firstNumber: 5 });
    expect(s).toEqual([
      { number: 5, dueDate: '2027-01-20', amount: 100 },
      { number: 6, dueDate: '2027-02-05', amount: 100 },
      { number: 7, dueDate: '2027-03-05', amount: 100 },
    ]);
  });

  it('works out the financed amount and total cost, and warns without changing anything', () => {
    const f = emiFigures({ price: 6_000_000, downPayment: 1_000_000, emi: 500_000, tenure: 10, format: fmt });
    expect(f).toEqual({
      financed: 5_000_000,
      totalEmi: 5_000_000,
      totalCost: 6_000_000,
      difference: 0,
      warnings: [],
    });
    const g = emiFigures({
      price: 6_000_000,
      downPayment: 1_000_000,
      emi: 450_000,
      tenure: 10,
      totalInterest: 10_000,
      processingFee: 99_900,
      format: fmt,
    });
    expect(g.totalCost).toBe(1_000_000 + 4_500_000 + 99_900);
    expect(g.warnings).toHaveLength(2);
    const h = emiFigures({ price: 6_000_000, downPayment: 0, emi: 550_000, tenure: 12, format: fmt });
    expect(h.difference).toBe(600_000);
    expect(h.warnings[0]).toContain('no interest');
  });

  it('reads an instalment’s state from its record and the date', () => {
    expect(instalmentState({ status: 'pending', dueDate: '2027-01-05' }, '2027-01-04')).toBe('upcoming');
    expect(instalmentState({ status: 'pending', dueDate: '2027-01-05' }, '2027-01-05')).toBe('due_today');
    expect(instalmentState({ status: 'pending', dueDate: '2027-01-05' }, '2027-01-06')).toBe('overdue');
    expect(instalmentState({ status: 'bounced', dueDate: '2027-01-05' }, '2027-01-06')).toBe('bounced');
    expect(instalmentState({ status: 'paid', dueDate: '2027-01-05' }, '2027-01-06')).toBe('paid');
  });

  it('parses reminder days and times', () => {
    expect(parseReminderDays('7, 1,3,3,4,x')).toEqual([1, 3, 7]);
    expect(isReminderTime('09:30')).toBe(true);
    expect(isReminderTime('24:00')).toBe(false);
  });
});
