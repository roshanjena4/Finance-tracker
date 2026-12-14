import { groupIndian, parseRupeesToPaise, type ParseError } from '@/domain/money/money';

const ERROR_TEXT: Record<ParseError, string> = {
  empty: 'Enter an amount.',
  invalid: 'Use digits only, for example 1,250.50.',
  'too-many-decimals': 'Use at most two digits after the decimal point.',
  'too-large': 'This amount is larger than the app supports.',
  negative: 'Enter the amount without a minus sign.',
};

/** Message for a parse error, for use by form schemas. */
export function currencyErrorMessage(error: ParseError): string {
  return ERROR_TEXT[error];
}

/** Regroups typed rupees on blur ("125000.5" becomes "1,25,000.50"); leaves invalid text alone. */
export function regroupRupees(text: string): string {
  const parsed = parseRupeesToPaise(text);
  if (!parsed.ok) return text;
  const rupees = Math.trunc(parsed.paise / 100);
  const paise = parsed.paise % 100;
  return `${groupIndian(String(rupees))}.${String(paise).padStart(2, '0')}`;
}
