import { describe, expect, it } from 'vitest';
import { compareFigures, monthsEnding, savingsOf, savingsPercent } from './figures';

describe('report figures', () => {
  it('savings and savings percentage', () => {
    expect(savingsOf(5_000_000, 3_000_000)).toBe(2_000_000);
    expect(savingsPercent(5_000_000, 2_000_000)).toBe(40);
    expect(savingsPercent(5_000_000, -1_000_000)).toBe(-20);
    expect(savingsPercent(0, -1_000_000)).toBeNull();
  });

  it('lines up two months, keeping keys found in either', () => {
    const a = new Map([
      ['food', { label: 'Food', amount: 100_000 }],
      ['rent', { label: 'Rent', amount: 1_500_000 }],
    ]);
    const b = new Map([
      ['food', { label: 'Food', amount: 150_000 }],
      ['travel', { label: 'Travel', amount: 50_000 }],
    ]);
    expect(compareFigures(a, b)).toEqual([
      { key: 'rent', label: 'Rent', group: undefined, a: 1_500_000, b: 0, change: -1_500_000, percent: -100 },
      { key: 'food', label: 'Food', group: undefined, a: 100_000, b: 150_000, change: 50_000, percent: 50 },
      { key: 'travel', label: 'Travel', group: undefined, a: 0, b: 50_000, change: 50_000, percent: null },
    ]);
  });

  it('lists months across a year end', () => {
    expect(monthsEnding('2027-02', 4)).toEqual(['2026-11', '2026-12', '2027-01', '2027-02']);
  });
});
