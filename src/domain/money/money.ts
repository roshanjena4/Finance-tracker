/**
 * Money is stored and computed as integer paise (MASTER_REQUIREMENTS §4).
 * Nothing in this module converts money to a floating-point number:
 * parsing works on the digit string, and formatting works on integer division.
 */

/** An amount in paise. Always a safe integer. */
export type Paise = number;

/**
 * The largest absolute amount the app accepts: ₹99,99,99,99,999.99 (just under ₹1 lakh crore).
 * Far below Number.MAX_SAFE_INTEGER, so sums of many such amounts stay exact.
 */
export const MAX_ABS_PAISE: Paise = 9_999_999_999_999;

export function isValidPaise(value: number): value is Paise {
  return Number.isSafeInteger(value) && Math.abs(value) <= MAX_ABS_PAISE;
}

export function assertPaise(value: number): Paise {
  if (!isValidPaise(value)) {
    throw new RangeError('Amount is not a valid whole number of paise within the supported range.');
  }
  return value;
}

export type ParseError = 'empty' | 'invalid' | 'too-many-decimals' | 'too-large' | 'negative';
export type ParseResult = { ok: true; paise: Paise } | { ok: false; error: ParseError };

/**
 * Parses what a person types into an amount field ("1,25,000.50", "₹ 500", "0.75") into paise.
 * Commas, spaces and a leading ₹ are ignored. Signs are not accepted: the direction of money
 * comes from the transaction type, never from a minus typed into the amount.
 */
export function parseRupeesToPaise(input: string): ParseResult {
  const cleaned = input.replace(/[\s,₹]/g, '');
  if (cleaned === '') return { ok: false, error: 'empty' };
  if (cleaned.startsWith('-') || cleaned.startsWith('−')) return { ok: false, error: 'negative' };

  const match = /^(\d*)(?:\.(\d*))?$/.exec(cleaned);
  if (!match) return { ok: false, error: 'invalid' };

  const wholeDigits = match[1] ?? '';
  const fractionDigits = match[2] ?? '';
  if (wholeDigits === '' && fractionDigits === '') return { ok: false, error: 'invalid' };
  if (fractionDigits.length > 2) return { ok: false, error: 'too-many-decimals' };

  const whole = wholeDigits.replace(/^0+(?=\d)/, '') || '0';
  // Compare digit counts before converting, so a huge input can never lose precision.
  if (whole.length > 11) return { ok: false, error: 'too-large' };

  const paise = Number(whole) * 100 + Number(fractionDigits.padEnd(2, '0'));
  if (paise > MAX_ABS_PAISE) return { ok: false, error: 'too-large' };
  return { ok: true, paise };
}

/** Groups a string of digits the Indian way: 1,25,000 and 12,34,56,789. */
export function groupIndian(digits: string): string {
  if (digits.length <= 3) return digits;
  const last3 = digits.slice(-3);
  const rest = digits.slice(0, -3);
  const pairs = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${pairs},${last3}`;
}

export type SignDisplay = 'negative' | 'always' | 'never';

export interface AmountParts {
  /** '+', '−' (U+2212) or '' */
  sign: string;
  /** Rupees with Indian grouping, without the ₹ symbol. */
  rupees: string;
  /** Always two digits. */
  paise: string;
  isNegative: boolean;
  isZero: boolean;
}

export function toAmountParts(value: Paise, signDisplay: SignDisplay = 'negative'): AmountParts {
  assertPaise(value);
  const abs = Math.abs(value);
  const rupees = Math.trunc(abs / 100);
  const paise = abs % 100;
  const isNegative = value < 0;
  const isZero = value === 0;
  let sign = '';
  if (signDisplay === 'always' && !isZero) sign = isNegative ? '−' : '+';
  if (signDisplay === 'negative' && isNegative) sign = '−';
  return {
    sign,
    rupees: groupIndian(String(rupees)),
    paise: String(paise).padStart(2, '0'),
    isNegative,
    isZero,
  };
}

/** "₹1,25,000.50", "−₹500.00", "+₹40,000.00" */
export function formatINR(value: Paise, signDisplay: SignDisplay = 'negative'): string {
  const p = toAmountParts(value, signDisplay);
  return `${p.sign}₹${p.rupees}.${p.paise}`;
}

/**
 * Inside a sentence ("₹420 left"), zero paise are dropped; other paise stay.
 * UI_DESIGN_GUIDELINES §16.
 */
export function formatINRInline(value: Paise, signDisplay: SignDisplay = 'negative'): string {
  const p = toAmountParts(value, signDisplay);
  return p.paise === '00' ? `${p.sign}₹${p.rupees}` : `${p.sign}₹${p.rupees}.${p.paise}`;
}

/** What a screen reader says: "minus 500 rupees", "plus 40,000 rupees 50 paise". */
export function speakINR(value: Paise, signDisplay: SignDisplay = 'negative'): string {
  const p = toAmountParts(value, signDisplay);
  const signWord = p.sign === '−' ? 'minus ' : p.sign === '+' ? 'plus ' : '';
  const paisePart = p.paise === '00' ? '' : ` ${String(Number(p.paise))} paise`;
  return `${signWord}${p.rupees} rupees${paisePart}`;
}

/**
 * Compact form for chart axes only (never a value of record): ₹950, ₹45,600, ₹1.25 L, ₹2.3 Cr.
 * Rounds to two decimals of a lakh or crore using integer arithmetic.
 */
export function formatINRCompact(value: Paise): string {
  assertPaise(value);
  const sign = value < 0 ? '−' : '';
  const rupees = Math.round(Math.abs(value) / 100);
  const scaled = (unit: number, suffix: string): string => {
    const hundredths = Math.round((rupees * 100) / unit);
    const whole = Math.trunc(hundredths / 100);
    const frac = String(hundredths % 100)
      .padStart(2, '0')
      .replace(/0+$/, '');
    return `${sign}₹${groupIndian(String(whole))}${frac ? `.${frac}` : ''} ${suffix}`;
  };
  if (rupees >= 1_00_00_000) return scaled(1_00_00_000, 'Cr');
  if (rupees >= 1_00_000) return scaled(1_00_000, 'L');
  return `${sign}₹${groupIndian(String(rupees))}`;
}
