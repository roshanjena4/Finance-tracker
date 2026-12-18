import dayjs from 'dayjs';

/** How a loan you gave earns interest (owner's decision, December 2026). */
export type InterestMethod = 'none' | 'fixed' | 'simple' | 'compound';
export type RatePeriod = 'year' | 'month';

export const INTEREST_METHODS: readonly InterestMethod[] = ['none', 'fixed', 'simple', 'compound'];

export interface LoanTerms {
  method: InterestMethod;
  /** The rate for one `period`, in basis points (2% a month = 200). Unused for none and fixed. */
  rateBps: number;
  period: RatePeriod;
  /** For 'fixed': the total agreed to be paid back (principal plus a fixed amount), in paise. */
  agreedAmount: number | null;
}

/** One movement on the loan, in paise. */
export interface LoanMovement {
  date: string;
  kind: 'lend' | 'principal' | 'interest';
  amount: number;
}

export interface LoanPosition {
  lent: number;
  principalRepaid: number;
  /** Principal still to come back. */
  outstanding: number;
  interestReceived: number;
  /** Interest the terms give up to `asOf` (an estimate for simple and compound). */
  interestEarned: number;
  /** Interest earned and not yet received. */
  interestDue: number;
  /** Outstanding principal plus interest due: everything still to come back. */
  receivable: number;
}

/** Daily rate as a fraction. A monthly rate is spread over the year's days (× 12 ÷ 365). */
function dailyRate(terms: LoanTerms): number {
  const r = terms.rateBps / 10_000;
  return terms.period === 'month' ? (r * 12) / 365 : r / 365;
}

function days(from: string, to: string): number {
  return Math.max(0, dayjs(to).diff(dayjs(from), 'day'));
}

/**
 * Works out where a loan you gave stands on `asOf` from its movements (lending, principal repaid,
 * interest received) and its terms.
 *
 * - none: no interest.
 * - fixed: the agreed total minus what was lent is the interest, owed whatever the dates.
 * - simple: interest accrues day by day on the principal still outstanding.
 * - compound: as simple, but each month (counted from the first lending) interest not yet received
 *   joins the balance and earns interest too.
 * Interest received pays off accrued interest first. Amounts are paise, rounded at the end; the
 * result is an estimate for display and is never posted to the ledger: interest becomes income only
 * when it is recorded as received.
 */
export function loanPosition(
  terms: LoanTerms,
  movements: readonly LoanMovement[],
  asOf: string,
): LoanPosition {
  const sorted = [...movements]
    .filter((m) => m.date <= asOf)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const lent = sorted.filter((m) => m.kind === 'lend').reduce((s, m) => s + m.amount, 0);
  const principalRepaid = sorted.filter((m) => m.kind === 'principal').reduce((s, m) => s + m.amount, 0);
  const interestReceived = sorted.filter((m) => m.kind === 'interest').reduce((s, m) => s + m.amount, 0);
  const outstanding = Math.max(0, lent - principalRepaid);

  let interestEarned = 0;
  if (terms.method === 'fixed') {
    interestEarned = Math.max(0, (terms.agreedAmount ?? lent) - lent);
  } else if (terms.method === 'simple' || terms.method === 'compound') {
    const rate = dailyRate(terms);
    const first = sorted.find((m) => m.kind === 'lend')?.date;
    if (first && rate > 0) {
      // Points in time where something changes: movements, and month-ends for compounding.
      const points: { date: string; movement?: LoanMovement; compound?: true }[] = sorted.map((m) => ({
        date: m.date,
        movement: m,
      }));
      if (terms.method === 'compound') {
        for (let k = 1; ; k += 1) {
          const date = dayjs(first).add(k, 'month').format('YYYY-MM-DD');
          if (date > asOf) break;
          points.push({ date, compound: true });
        }
      }
      // Same day: compounding first (it closes the month), then the day's movements.
      points.sort((a, b) =>
        a.date < b.date ? -1 : a.date > b.date ? 1 : a.compound ? -1 : b.compound ? 1 : 0,
      );
      let principal = 0;
      let capitalised = 0; // compound: unpaid interest that now earns interest
      let accrued = 0; // interest since the last compounding (all of it, for simple)
      let at = first;
      const accrue = (to: string) => {
        const add = (principal + capitalised) * rate * days(at, to);
        accrued += add;
        interestEarned += add;
        at = to;
      };
      for (const p of points) {
        accrue(p.date);
        if (p.compound) {
          capitalised += accrued;
          accrued = 0;
        } else if (p.movement?.kind === 'lend') {
          principal += p.movement.amount;
        } else if (p.movement?.kind === 'principal') {
          principal = Math.max(0, principal - p.movement.amount);
        } else if (p.movement?.kind === 'interest') {
          // Pays the newest interest first, then what was capitalised.
          let left = p.movement.amount;
          const fromAccrued = Math.min(accrued, left);
          accrued -= fromAccrued;
          left -= fromAccrued;
          capitalised = Math.max(0, capitalised - left);
        }
      }
      accrue(asOf);
    }
  }
  interestEarned = Math.round(interestEarned);
  const interestDue = Math.max(0, interestEarned - interestReceived);
  return {
    lent,
    principalRepaid,
    outstanding,
    interestReceived,
    interestEarned,
    interestDue,
    receivable: outstanding + interestDue,
  };
}
