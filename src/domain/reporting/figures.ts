import type { Paise } from '@/domain/money/money';

/**
 * Monthly savings (product decision, 14 December 2026): income − expenses. Income is salary,
 * interest, dividends and cashback; expenses are what the person bears. Realised gains are
 * reported separately and are not part of savings. Money moved into investments or used to pay a
 * card bill is neither.
 */
export function savingsOf(income: Paise, expenses: Paise): Paise {
  return income - expenses;
}

/** Savings as a whole percentage of income, rounded toward zero; null when there was no income. */
export function savingsPercent(income: Paise, savings: Paise): number | null {
  if (income <= 0) return null;
  return Math.trunc((savings * 100) / income);
}

export interface CompareRow {
  key: string;
  label: string;
  /** Optional grouping label, e.g. the parent category of a subcategory. */
  group?: string | undefined;
  a: Paise;
  b: Paise;
  /** b − a */
  change: Paise;
  /** Whole percent change from a to b; null when a is zero. */
  percent: number | null;
}

export interface Labelled {
  label: string;
  group?: string | undefined;
  amount: Paise;
}

/**
 * Lines up two sets of figures by key, keeping every key that appears in either (a missing side is
 * zero), sorted by the larger of the two amounts. Rows that are zero on both sides are dropped unless
 * `keepZero` is set (for fixed rows such as the summary).
 */
export function compareFigures(
  a: ReadonlyMap<string, Labelled>,
  b: ReadonlyMap<string, Labelled>,
  options: { keepZero?: boolean } = {},
): CompareRow[] {
  const keys = new Set([...a.keys(), ...b.keys()]);
  const rows: CompareRow[] = [];
  for (const key of keys) {
    const left = a.get(key);
    const right = b.get(key);
    const av = left?.amount ?? 0;
    const bv = right?.amount ?? 0;
    if (av === 0 && bv === 0 && !options.keepZero) continue;
    rows.push({
      key,
      label: right?.label ?? left?.label ?? key,
      group: right?.group ?? left?.group,
      a: av,
      b: bv,
      change: bv - av,
      percent: av === 0 ? null : Math.trunc(((bv - av) * 100) / Math.abs(av)),
    });
  }
  return rows.sort((x, y) => Math.max(Math.abs(y.a), Math.abs(y.b)) - Math.max(Math.abs(x.a), Math.abs(x.b)));
}

/** Months ending with `last`, oldest first: ("2026-12", 3) → 2026-10, 2026-11, 2026-12. */
export function monthsEnding(last: string, count: number): string[] {
  const [y, m] = last.split('-').map(Number);
  const out: string[] = [];
  for (let i = count - 1; i >= 0; i -= 1) {
    const index = (y ?? 0) * 12 + ((m ?? 1) - 1) - i;
    out.push(`${String(Math.floor(index / 12))}-${String((index % 12) + 1).padStart(2, '0')}`);
  }
  return out;
}
