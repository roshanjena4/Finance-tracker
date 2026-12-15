import { useCountUp } from '@/hooks/use-count-up';
import { AmountText, type AmountTextProps } from './AmountText';

/**
 * An amount that counts to its value when it first appears or changes (see useCountUp).
 * Assistive technology reads only the final value; the moving figure is hidden from it.
 */
export function AnimatedAmount({ value, ...rest }: AmountTextProps) {
  const shown = useCountUp(value);
  return (
    <span className="inline-grid">
      <AmountText value={value} {...rest} className="sr-only" />
      <span aria-hidden="true" className="contents">
        <AmountText value={shown} {...rest} />
      </span>
    </span>
  );
}
