import type { Paise } from '@/domain/money/money';

export type InvestmentType =
  | 'stock'
  | 'mutual_fund'
  | 'physical_metal'
  | 'fixed_deposit'
  | 'recurring_deposit'
  | 'ppf'
  | 'epf'
  | 'loan_given'
  | 'other_asset';

export const INVESTMENT_TYPES: readonly InvestmentType[] = [
  'stock',
  'mutual_fund',
  'physical_metal',
  'fixed_deposit',
  'recurring_deposit',
  'ppf',
  'epf',
  'loan_given',
  'other_asset',
];

export type InvestmentAction =
  | 'buy'
  | 'opening'
  | 'salary_contribution'
  | 'sell'
  | 'withdraw'
  | 'interest_paid'
  | 'interest_credited'
  | 'dividend'
  | 'charge';

export const INVESTMENT_ACTIONS: readonly InvestmentAction[] = [
  'buy',
  'opening',
  'salary_contribution',
  'sell',
  'withdraw',
  'interest_paid',
  'interest_credited',
  'dividend',
  'charge',
];

export type Metal = 'gold' | 'silver';
export const PURITIES: Record<Metal, readonly string[]> = {
  gold: ['24K', '22K', '18K'],
  silver: ['999', '925'],
};

/**
 * Stocks and mutual funds (including paper gold and silver) count at their latest entered price;
 * everything else counts at its book value: what was paid, plus credited interest, less what came
 * back (product decision, 14 December 2026).
 */
export function isMarketValued(type: InvestmentType): boolean {
  return type === 'stock' || type === 'mutual_fund';
}

/** Types whose quantity is tracked in units. */
export function hasUnits(type: InvestmentType): boolean {
  return isMarketValued(type);
}

/** What can happen to each type of investment after it is created. */
export const ACTIONS_BY_TYPE: Readonly<Record<InvestmentType, readonly InvestmentAction[]>> = {
  stock: ['buy', 'sell', 'dividend', 'charge'],
  mutual_fund: ['buy', 'sell', 'dividend', 'charge'],
  physical_metal: ['sell'],
  fixed_deposit: ['interest_credited', 'interest_paid', 'withdraw'],
  recurring_deposit: ['buy', 'interest_credited', 'withdraw'],
  ppf: ['buy', 'interest_credited', 'withdraw'],
  epf: ['buy', 'salary_contribution', 'interest_credited', 'withdraw'],
  loan_given: ['buy', 'withdraw', 'interest_paid'],
  other_asset: ['sell'],
};

/** Actions that move money into or out of a bank or cash account. */
export function movesAccount(action: InvestmentAction): boolean {
  return action !== 'opening' && action !== 'salary_contribution' && action !== 'interest_credited';
}

/** Actions that are income or spending, and so carry a category. */
export function needsCategory(action: InvestmentAction): 'income' | 'expense' | null {
  if (
    action === 'interest_paid' ||
    action === 'interest_credited' ||
    action === 'dividend' ||
    action === 'salary_contribution'
  )
    return 'income';
  if (action === 'charge') return 'expense';
  return null;
}

// Quantities and prices. Units are stored in thousandths (mutual fund units have three decimals);
// prices per unit in ten-thousandths of a rupee (NAVs have four decimals). Value is exact paise.

export const UNIT_SCALE = 1000;
export const PRICE_SCALE = 10_000;

/** Parses "12", "12.5" or "12.345" units into thousandths. */
export function parseUnits(text: string): number | null {
  const match = /^(\d{1,9})(?:\.(\d{1,3}))?$/.exec(text.trim().replace(/,/g, ''));
  if (!match) return null;
  const value = Number(match[1]) * UNIT_SCALE + Number((match[2] ?? '').padEnd(3, '0'));
  return value > 0 ? value : null;
}

/** Parses a price like "45.1234" into ten-thousandths of a rupee. */
export function parsePrice(text: string): number | null {
  const match = /^(\d{1,10})(?:\.(\d{1,4}))?$/.exec(text.trim().replace(/,/g, ''));
  if (!match) return null;
  return Number(match[1]) * PRICE_SCALE + Number((match[2] ?? '').padEnd(4, '0'));
}

export function formatUnits(milli: number): string {
  const whole = Math.trunc(milli / UNIT_SCALE);
  const frac = String(milli % UNIT_SCALE)
    .padStart(3, '0')
    .replace(/0+$/, '');
  return frac ? `${whole.toLocaleString('en-IN')}.${frac}` : whole.toLocaleString('en-IN');
}

/** Units × price, rounded to the nearest paisa, exactly (BigInt). */
export function marketValue(unitsMilli: number, priceE4: number): Paise {
  // value in paise = units × price ₹ × 100 = (milli / 1000) × (e4 / 10000) × 100 = milli × e4 / 100000
  const num = BigInt(unitsMilli) * BigInt(priceE4);
  const den = 100_000n;
  return Number((2n * num + den) / (2n * den));
}

/** Physical metal price: rate per gram × weight + making charges + GST, exactly. */
export function metalPrice(input: {
  weightMg: number;
  ratePerGramPaise: number;
  makingPaise: number;
  gstPaise: number;
}): Paise {
  const metal = (BigInt(input.weightMg) * BigInt(input.ratePerGramPaise) * 2n + 1000n) / 2000n;
  return Number(metal) + input.makingPaise + input.gstPaise;
}
