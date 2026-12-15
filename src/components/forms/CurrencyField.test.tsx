import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import type { Paise } from '@/domain/money/money';
import { CurrencyField } from './CurrencyField';

function Harness({ onPaise }: { onPaise: (paise: Paise | null) => void }) {
  const [text, setText] = useState('');
  return (
    <CurrencyField
      label="Amount"
      required
      value={text}
      onValueChange={(next, paise) => {
        setText(next);
        onPaise(paise);
      }}
    />
  );
}

describe('CurrencyField', () => {
  it('reports whole paise and regroups on blur', async () => {
    const onPaise = vi.fn();
    render(<Harness onPaise={onPaise} />);
    const input = screen.getByLabelText(/Amount/);
    // The app's number keypad replaces the system keyboard (NumberKeypad.tsx).
    expect(input).toHaveAttribute('inputmode', 'none');
    expect(input).toHaveAttribute('data-keypad', 'decimal');
    await userEvent.type(input, '125000.5');
    expect(onPaise).toHaveBeenLastCalledWith(12500050);
    await userEvent.tab();
    expect(input).toHaveValue('1,25,000.50');
  });

  it('explains an invalid amount after the field is left', async () => {
    render(<Harness onPaise={() => undefined} />);
    const input = screen.getByLabelText(/Amount/);
    await userEvent.type(input, '10.555');
    expect(input).not.toHaveAttribute('aria-invalid');
    await userEvent.tab();
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription('Use at most two digits after the decimal point.');
  });
});
