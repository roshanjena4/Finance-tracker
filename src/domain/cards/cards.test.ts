import {
  closedStatementDates,
  dueDateFor,
  firstStatementOnOrAfter,
  statementDateAfterMonths,
} from './cycles';
import { emiSchedule, estimateMinimumDue } from './emi';

describe('billing cycles', () => {
  it('handles statement days beyond the end of short months', () => {
    expect(statementDateAfterMonths('2026-01-31', 31, 1)).toBe('2026-02-28');
    expect(statementDateAfterMonths('2028-01-31', 31, 1)).toBe('2028-02-29');
    expect(statementDateAfterMonths('2026-02-28', 31, 1)).toBe('2026-03-31');
  });

  it('finds the first statement on or after a date', () => {
    expect(firstStatementOnOrAfter('2026-12-01', 15)).toBe('2026-12-15');
    expect(firstStatementOnOrAfter('2026-12-15', 15)).toBe('2026-12-15');
    expect(firstStatementOnOrAfter('2026-12-16', 15)).toBe('2027-01-15');
  });

  it('puts the due date after the statement date', () => {
    expect(dueDateFor('2026-12-15', 5)).toBe('2027-01-05');
    expect(dueDateFor('2026-12-05', 25)).toBe('2026-12-25');
    expect(dueDateFor('2026-01-31', 20)).toBe('2026-02-20');
  });

  it('closes statements only after their statement day has passed', () => {
    expect(
      closedStatementDates({ start: '2026-10-01', statementDay: 15, lastEnd: null, today: '2026-12-15' }),
    ).toEqual(['2026-10-15', '2026-11-15']);
    expect(
      closedStatementDates({
        start: '2026-10-01',
        statementDay: 15,
        lastEnd: '2026-11-15',
        today: '2026-12-16',
      }),
    ).toEqual(['2026-12-15']);
    expect(
      closedStatementDates({
        start: '2026-10-01',
        statementDay: 15,
        lastEnd: '2026-12-15',
        today: '2026-12-20',
      }),
    ).toEqual([]);
  });
});

describe('EMI schedule', () => {
  it('matches a standard reducing-balance schedule and repays the principal exactly', () => {
    // ₹12,000 over 3 months at 15% a year: r = 0.0125, (1.0125)^3 = 1.037970703125,
    // EMI = 150 × 1.037970703125 / 0.037970703125 = ₹4,100.41.
    const schedule = emiSchedule({ principal: 1_200_000, months: 3, annualRateBps: 1500, gstRateBps: 1800 });
    expect(schedule.reduce((s, i) => s + i.principal, 0)).toBe(1_200_000);
    expect(schedule[0]).toEqual({ number: 1, principal: 395_041, interest: 15_000, gst: 2_700 });
    const totals = schedule.map((i) => i.principal + i.interest);
    expect(totals.slice(0, 2)).toEqual([410_041, 410_041]);
    expect(Math.abs((totals[2] ?? 0) - 410_041)).toBeLessThanOrEqual(2);
  });

  it('splits a no-cost EMI evenly, the remainder on the last month', () => {
    expect(
      emiSchedule({ principal: 1_000, months: 3, annualRateBps: 0, gstRateBps: 1800 }).map(
        (i) => i.principal,
      ),
    ).toEqual([333, 333, 334]);
  });

  it('refuses impossible plans', () => {
    expect(() => emiSchedule({ principal: 0, months: 3, annualRateBps: 0, gstRateBps: 0 })).toThrow(
      RangeError,
    );
    expect(() => emiSchedule({ principal: 100, months: 0, annualRateBps: 0, gstRateBps: 0 })).toThrow(
      RangeError,
    );
  });
});

describe('minimum due estimate', () => {
  it('is 5% with a ₹200 floor, never more than the total, plus EMI due', () => {
    expect(estimateMinimumDue(1_000_000, 0)).toBe(50_000);
    expect(estimateMinimumDue(100_000, 0)).toBe(20_000);
    expect(estimateMinimumDue(15_000, 0)).toBe(15_000);
    expect(estimateMinimumDue(1_400_000, 400_000)).toBe(450_000);
    expect(estimateMinimumDue(0, 0)).toBe(0);
  });
});
