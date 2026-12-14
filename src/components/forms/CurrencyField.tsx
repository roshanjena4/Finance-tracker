import { useState, type Ref } from 'react';
import { parseRupeesToPaise, type Paise } from '@/domain/money/money';
import { currencyErrorMessage, regroupRupees } from './currency-input';
import { TextField, type TextFieldProps } from './TextField';

export interface CurrencyFieldProps extends Omit<
  TextFieldProps,
  'value' | 'onChange' | 'type' | 'inputMode' | 'prefix' | 'defaultValue'
> {
  /** The text in the field. Keep it as text; convert with parseRupeesToPaise when saving. */
  value: string;
  onValueChange: (text: string, paise: Paise | null) => void;
  ref?: Ref<HTMLInputElement>;
}

/**
 * Amount entry in rupees. The value stays a string while typing and is converted to whole paise
 * by the domain parser; it is never parsed as a floating-point number.
 */
export function CurrencyField({ value, onValueChange, onBlur, error, ...rest }: CurrencyFieldProps) {
  const [touched, setTouched] = useState(false);
  const parsed = value.trim() === '' ? null : parseRupeesToPaise(value);
  const ownError = touched && parsed && !parsed.ok ? currencyErrorMessage(parsed.error) : undefined;

  return (
    <TextField
      {...rest}
      type="text"
      inputMode="decimal"
      autoComplete="off"
      prefix="₹"
      value={value}
      error={error ?? ownError}
      onChange={(event) => {
        const text = event.target.value;
        const result = parseRupeesToPaise(text);
        onValueChange(text, result.ok ? result.paise : null);
      }}
      onBlur={(event) => {
        setTouched(true);
        const regrouped = regroupRupees(value);
        if (regrouped !== value) {
          const result = parseRupeesToPaise(regrouped);
          onValueChange(regrouped, result.ok ? result.paise : null);
        }
        onBlur?.(event);
      }}
    />
  );
}
