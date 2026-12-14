import { describe, expect, it } from 'vitest';
import {
  describeSchedule,
  dueOccurrences,
  findScheduleProblem,
  firstIndexOnOrAfter,
  nextOccurrenceOnOrAfter,
  occurrenceDate,
  type Schedule,
} from './schedule';

const monthly = (startDate: string, endDate: string | null = null): Schedule => ({
  frequency: 'monthly',
  every: 1,
  startDate,
  endDate,
});

describe('recurring schedule', () => {
  it('counts every date from the start, so month ends do not drift', () => {
    const s = monthly('2026-01-31');
    expect([0, 1, 2, 3].map((i) => occurrenceDate(s, i))).toEqual([
      '2026-01-31',
      '2026-02-28',
      '2026-03-31',
      '2026-04-30',
    ]);
    const leap: Schedule = { frequency: 'yearly', every: 1, startDate: '2028-02-29', endDate: null };
    expect(occurrenceDate(leap, 1)).toBe('2029-02-28');
    expect(occurrenceDate(leap, 4)).toBe('2032-02-29');
  });

  it('supports days, weeks and intervals', () => {
    expect(occurrenceDate({ frequency: 'daily', every: 1, startDate: '2026-12-30', endDate: null }, 3)).toBe(
      '2027-01-02',
    );
    expect(occurrenceDate({ frequency: 'weekly', every: 2, startDate: '2026-12-01', endDate: null }, 2)).toBe(
      '2026-12-29',
    );
    expect(
      occurrenceDate({ frequency: 'monthly', every: 3, startDate: '2026-11-15', endDate: null }, 1),
    ).toBe('2027-02-15');
  });

  it('returns every missed occurrence up to today, and the next cursor', () => {
    const s = monthly('2026-09-05');
    expect(dueOccurrences(s, 0, '2026-12-14')).toEqual({
      dates: ['2026-09-05', '2026-10-05', '2026-11-05', '2026-12-05'],
      next: 4,
    });
    // Running again from the cursor creates nothing new.
    expect(dueOccurrences(s, 4, '2026-12-14')).toEqual({ dates: [], next: 4 });
    expect(dueOccurrences(s, 4, '2027-01-05').dates).toEqual(['2027-01-05']);
  });

  it('stops at the end date and at the limit', () => {
    expect(dueOccurrences(monthly('2026-09-05', '2026-10-31'), 0, '2026-12-14').dates).toEqual([
      '2026-09-05',
      '2026-10-05',
    ]);
    const daily: Schedule = { frequency: 'daily', every: 1, startDate: '2026-01-01', endDate: null };
    expect(dueOccurrences(daily, 0, '2026-12-31', 10)).toMatchObject({ next: 10 });
  });

  it('finds the next occurrence on or after a date', () => {
    expect(nextOccurrenceOnOrAfter(monthly('2026-01-31'), '2026-02-01')).toBe('2026-02-28');
    expect(nextOccurrenceOnOrAfter(monthly('2026-01-31'), '2026-12-14')).toBe('2026-12-31');
    expect(nextOccurrenceOnOrAfter(monthly('2027-01-01'), '2026-12-14')).toBe('2027-01-01');
    expect(nextOccurrenceOnOrAfter(monthly('2026-01-05', '2026-06-30'), '2026-12-14')).toBeNull();
  });

  it('finds the first index on or after a date', () => {
    expect(firstIndexOnOrAfter(monthly('2026-01-31'), '2026-03-01')).toBe(2);
    expect(firstIndexOnOrAfter(monthly('2026-01-31'), '2026-01-01')).toBe(0);
    expect(
      firstIndexOnOrAfter(
        { frequency: 'weekly', every: 2, startDate: '2026-12-01', endDate: null },
        '2026-12-16',
      ),
    ).toBe(2);
  });

  it('validates the schedule and describes it', () => {
    expect(findScheduleProblem({ ...monthly('2026-12-01'), every: 0 })).toBe('every');
    expect(findScheduleProblem(monthly('2026-12-01', '2026-11-30'))).toBe('end-before-start');
    expect(findScheduleProblem(monthly('2026-02-30'))).toBe('start');
    expect(findScheduleProblem(monthly('2026-12-01'))).toBeNull();
    expect(describeSchedule({ frequency: 'monthly', every: 1 })).toBe('Every month');
    expect(describeSchedule({ frequency: 'weekly', every: 2 })).toBe('Every 2 weeks');
  });
});
