import { sumLines } from '@/domain/accounting/journal';
import { investmentEntry } from './posting';
import { formatUnits, marketValue, metalPrice, parsePrice, parseUnits } from './types';

const ledgers = {
  holding: 10,
  account: 1,
  openingEquity: 2,
  salaryIncome: 3,
  investmentIncome: 4,
  gains: 5,
  expense: 6,
};

describe('investment arithmetic', () => {
  it('parses units and prices exactly', () => {
    expect(parseUnits('12.345')).toBe(12_345);
    expect(parseUnits('100')).toBe(100_000);
    expect(parseUnits('1.2345')).toBeNull();
    expect(parsePrice('45.1234')).toBe(451_234);
    expect(parsePrice('2,450.5')).toBe(24_505_000);
    expect(formatUnits(12_340)).toBe('12.34');
  });

  it('values holdings to the paisa', () => {
    expect(marketValue(12_345, 451_234)).toBe(55_705); // 12.345 × ₹45.1234 = ₹557.05
    expect(marketValue(10_000, 24_505_000)).toBe(2_450_500); // 10 × ₹2,450.50
  });

  it('prices physical metal from weight, rate, making charges and GST', () => {
    // 10.5 g at ₹7,000.00/g = ₹73,500 + ₹5,000 making + ₹2,355 GST
    expect(
      metalPrice({ weightMg: 10_500, ratePerGramPaise: 700_000, makingPaise: 500_000, gstPaise: 235_500 }),
    ).toBe(8_085_500);
  });
});

describe('investment posting rules', () => {
  it('every entry balances', () => {
    for (const action of [
      'buy',
      'opening',
      'salary_contribution',
      'withdraw',
      'interest_paid',
      'interest_credited',
      'dividend',
      'charge',
    ] as const) {
      expect(sumLines(investmentEntry({ action, date: '2026-12-01', amount: 5_000, ledgers }).lines)).toBe(
        0n,
      );
    }
  });

  it('a sale takes cost off the holding and books the entered profit or loss', () => {
    const profit = investmentEntry({
      action: 'sell',
      date: '2026-12-01',
      amount: 12_000,
      gain: 2_000,
      ledgers,
    });
    expect(profit.lines).toEqual([
      { accountId: 1, amount: 12_000 },
      { accountId: 10, amount: -10_000 },
      { accountId: 5, amount: -2_000 },
    ]);
    const loss = investmentEntry({
      action: 'sell',
      date: '2026-12-01',
      amount: 8_000,
      gain: -2_000,
      ledgers,
    });
    expect(loss.lines).toContainEqual({ accountId: 5, amount: 2_000 });
    expect(sumLines(loss.lines)).toBe(0n);
    expect(() =>
      investmentEntry({ action: 'sell', date: '2026-12-01', amount: 1_000, gain: 1_500, ledgers }),
    ).toThrow();
  });

  it('interest credited into a deposit grows it and is income once', () => {
    expect(
      investmentEntry({ action: 'interest_credited', date: '2026-12-01', amount: 700, ledgers }).lines,
    ).toEqual([
      { accountId: 10, amount: 700 },
      { accountId: 4, amount: -700 },
    ]);
  });
});
