import {
  MAX_ABS_PAISE,
  formatINR,
  formatINRCompact,
  formatINRInline,
  groupIndian,
  isValidPaise,
  parseRupeesToPaise,
  speakINR,
  toAmountParts,
} from './money';

describe('parseRupeesToPaise', () => {
  it.each([
    ['1000', 100000],
    ['250.50', 25050],
    ['0.75', 75],
    ['.5', 50],
    ['1,25,000.50', 12500050],
    ['₹ 1,000', 100000],
    ['007.10', 710],
    ['0', 0],
    ['12.', 1200],
  ])('parses %s to %i paise', (input, expected) => {
    expect(parseRupeesToPaise(input)).toEqual({ ok: true, paise: expected });
  });

  it('never introduces floating-point error (0.1 + 0.2 style inputs)', () => {
    expect(parseRupeesToPaise('0.29')).toEqual({ ok: true, paise: 29 });
    expect(parseRupeesToPaise('1.13')).toEqual({ ok: true, paise: 113 });
    expect(parseRupeesToPaise('4.35')).toEqual({ ok: true, paise: 435 });
    expect(parseRupeesToPaise('99999999999.99')).toEqual({ ok: true, paise: MAX_ABS_PAISE });
  });

  it.each([
    ['', 'empty'],
    ['  ', 'empty'],
    ['abc', 'invalid'],
    ['1.2.3', 'invalid'],
    ['.', 'invalid'],
    ['1e5', 'invalid'],
    ['1.005', 'too-many-decimals'],
    ['-5', 'negative'],
    ['−5', 'negative'],
    ['100000000000', 'too-large'],
    ['999999999999999999999', 'too-large'],
  ])('rejects %j with %s', (input, error) => {
    expect(parseRupeesToPaise(input)).toEqual({ ok: false, error });
  });
});

describe('groupIndian', () => {
  it.each([
    ['0', '0'],
    ['999', '999'],
    ['1000', '1,000'],
    ['125000', '1,25,000'],
    ['1234567', '12,34,567'],
    ['123456789', '12,34,56,789'],
  ])('groups %s as %s', (input, expected) => {
    expect(groupIndian(input)).toBe(expected);
  });
});

describe('formatINR', () => {
  it('formats the requirement example', () => {
    expect(formatINR(12500050)).toBe('₹1,25,000.50');
  });
  it('uses a true minus sign for negatives', () => {
    expect(formatINR(-50000)).toBe('−₹500.00');
  });
  it('can always show the sign', () => {
    expect(formatINR(4000000, 'always')).toBe('+₹40,000.00');
    expect(formatINR(0, 'always')).toBe('₹0.00');
  });
  it('can hide the sign', () => {
    expect(formatINR(-500000, 'never')).toBe('₹5,000.00');
  });
  it('rejects non-integer or out-of-range values', () => {
    expect(() => formatINR(1.5)).toThrow(RangeError);
    expect(() => formatINR(MAX_ABS_PAISE + 1)).toThrow(RangeError);
    expect(() => formatINR(Number.NaN)).toThrow(RangeError);
  });
});

describe('toAmountParts', () => {
  it('splits rupees and paise', () => {
    expect(toAmountParts(75)).toEqual({
      sign: '',
      rupees: '0',
      paise: '75',
      isNegative: false,
      isZero: false,
    });
  });
});

describe('formatINRInline', () => {
  it('drops zero paise inside sentences and keeps others', () => {
    expect(formatINRInline(42000)).toBe('₹420');
    expect(formatINRInline(42050)).toBe('₹420.50');
  });
});

describe('speakINR', () => {
  it('reads amounts in words for screen readers', () => {
    expect(speakINR(-50000)).toBe('minus 500 rupees');
    expect(speakINR(4000050, 'always')).toBe('plus 40,000 rupees 50 paise');
    expect(speakINR(5)).toBe('0 rupees 5 paise');
  });
});

describe('formatINRCompact', () => {
  it.each([
    [95000, '₹950'],
    [4560000, '₹45,600'],
    [12500000, '₹1.25 L'],
    [10000000, '₹1 L'],
    [2300000000, '₹2.3 Cr'],
    [-12500000, '−₹1.25 L'],
  ])('formats %i paise as %s', (input, expected) => {
    expect(formatINRCompact(input)).toBe(expected);
  });
});

describe('isValidPaise', () => {
  it('accepts safe integers within range only', () => {
    expect(isValidPaise(0)).toBe(true);
    expect(isValidPaise(-MAX_ABS_PAISE)).toBe(true);
    expect(isValidPaise(0.1)).toBe(false);
    expect(isValidPaise(Infinity)).toBe(false);
  });
});
