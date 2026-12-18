import { loanPosition, type LoanMovement, type LoanTerms } from './interest';

const lend = (date: string, amount: number): LoanMovement => ({ date, kind: 'lend', amount });
const terms = (t: Partial<LoanTerms>): LoanTerms => ({
  method: 'none',
  rateBps: 0,
  period: 'year',
  agreedAmount: null,
  ...t,
});

describe('loanPosition', () => {
  it('no interest: only the principal comes back', () => {
    const p = loanPosition(terms({ method: 'none' }), [lend('2026-01-01', 10_000_00)], '2026-12-31');
    expect(p).toMatchObject({
      lent: 10_000_00,
      outstanding: 10_000_00,
      interestEarned: 0,
      interestDue: 0,
      receivable: 10_000_00,
    });
  });

  it('fixed: the agreed total minus what was lent, owed whatever the dates', () => {
    const p = loanPosition(
      terms({ method: 'fixed', agreedAmount: 12_000_00 }),
      [lend('2026-01-01', 10_000_00), { date: '2026-03-01', kind: 'interest', amount: 500_00 }],
      '2026-02-01',
    );
    // The interest received in March is after asOf, so it does not count yet.
    expect(p).toMatchObject({ interestEarned: 2_000_00, interestDue: 2_000_00, receivable: 12_000_00 });
  });

  it('simple, 12% a year: one year on ₹10,000 earns ₹1,200', () => {
    const p = loanPosition(
      terms({ method: 'simple', rateBps: 1200, period: 'year' }),
      [lend('2025-01-01', 10_000_00)],
      '2026-01-01',
    );
    expect(p.interestEarned).toBe(1_200_00);
    expect(p.receivable).toBe(11_200_00);
  });

  it('simple, 2% a month equals 24% a year, and accrues only on what is still outstanding', () => {
    const monthly = loanPosition(
      terms({ method: 'simple', rateBps: 200, period: 'month' }),
      [lend('2025-01-01', 10_000_00)],
      '2026-01-01',
    );
    expect(monthly.interestEarned).toBe(2_400_00);
    // Half repaid after 182.5 days... (183 days here): the second part earns on ₹5,000 only.
    const partly = loanPosition(
      terms({ method: 'simple', rateBps: 1200, period: 'year' }),
      [lend('2025-01-01', 10_000_00), { date: '2025-07-03', kind: 'principal', amount: 5_000_00 }],
      '2026-01-01',
    );
    const expected = Math.round(10_000_00 * 0.12 * (183 / 365) + 5_000_00 * 0.12 * (182 / 365));
    expect(partly.interestEarned).toBe(expected);
    expect(partly.outstanding).toBe(5_000_00);
  });

  it('interest-only payments reduce what is due, never below zero; the principal is unchanged', () => {
    const p = loanPosition(
      terms({ method: 'simple', rateBps: 1200, period: 'year' }),
      [lend('2025-01-01', 10_000_00), { date: '2026-01-01', kind: 'interest', amount: 2_000_00 }],
      '2026-01-01',
    );
    expect(p).toMatchObject({
      outstanding: 10_000_00,
      interestReceived: 2_000_00,
      interestDue: 0,
      receivable: 10_000_00,
    });
  });

  it('compound monthly earns more than simple over a year, and equals it for one month', () => {
    const movements = [lend('2025-01-01', 10_000_00)];
    const simple = loanPosition(
      terms({ method: 'simple', rateBps: 200, period: 'month' }),
      movements,
      '2026-01-01',
    );
    const compound = loanPosition(
      terms({ method: 'compound', rateBps: 200, period: 'month' }),
      movements,
      '2026-01-01',
    );
    expect(compound.interestEarned).toBeGreaterThan(simple.interestEarned);
    // Roughly 1.02^12 − 1 = 26.8% on ₹10,000 (day counts vary a little by month).
    expect(compound.interestEarned).toBeGreaterThan(2_600_00);
    expect(compound.interestEarned).toBeLessThan(2_750_00);
    const oneMonthSimple = loanPosition(
      terms({ method: 'simple', rateBps: 200, period: 'month' }),
      movements,
      '2025-02-01',
    );
    const oneMonthCompound = loanPosition(
      terms({ method: 'compound', rateBps: 200, period: 'month' }),
      movements,
      '2025-02-01',
    );
    expect(oneMonthCompound.interestEarned).toBe(oneMonthSimple.interestEarned);
  });

  it('a full repayment stops interest from then on', () => {
    const p = loanPosition(
      terms({ method: 'simple', rateBps: 1200, period: 'year' }),
      [lend('2025-01-01', 10_000_00), { date: '2025-07-01', kind: 'principal', amount: 10_000_00 }],
      '2026-12-31',
    );
    expect(p.outstanding).toBe(0);
    expect(p.interestEarned).toBe(Math.round(10_000_00 * 0.12 * (181 / 365)));
  });
});
