import { describe, expect, it } from 'vitest';
import { addMonths, budgetStatus, isBudgetMonth, monthName, monthRange } from './budget';

describe('budget rules', () => {
  it('works out remaining, percent and level', () => {
    expect(budgetStatus(1_000_000, 500_000, 80)).toEqual({
      budget: 1_000_000,
      spent: 500_000,
      remaining: 500_000,
      percent: 50,
      level: 'ok',
    });
    expect(budgetStatus(1_000_000, 800_000, 80).level).toBe('warning');
    expect(budgetStatus(1_000_000, 799_999, 80).level).toBe('ok');
    expect(budgetStatus(1_000_000, 1_000_000, 80)).toMatchObject({ level: 'warning', percent: 100 });
    expect(budgetStatus(1_000_000, 1_250_000, 80)).toMatchObject({
      level: 'exceeded',
      remaining: -250_000,
      percent: 125,
    });
  });

  it('never shows a negative percent when refunds exceed spending', () => {
    expect(budgetStatus(1_000_000, -5_000, 80)).toMatchObject({
      percent: 0,
      level: 'ok',
      remaining: 1_005_000,
    });
  });

  it('handles months', () => {
    expect(isBudgetMonth('2026-12')).toBe(true);
    expect(isBudgetMonth('2026-13')).toBe(false);
    expect(monthRange('2027-02')).toEqual({ from: '2027-02-01', to: '2027-02-28' });
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2027-01', -1)).toBe('2026-12');
    expect(monthName('2026-12')).toBe('December 2026');
  });
});
