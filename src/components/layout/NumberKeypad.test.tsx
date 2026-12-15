import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { MemoryRouter } from 'react-router';
import { CurrencyField } from '@/components/forms/CurrencyField';
import { TextField } from '@/components/forms/TextField';
import { applyKey } from './keypad-input';
import { NumberKeypadHost } from './NumberKeypad';

const end = (text: string) => ({ start: text.length, end: text.length });

describe('applyKey', () => {
  it('types digits and one decimal point, at most two decimals', () => {
    expect(applyKey('12', end('12'), '5', 'decimal')).toEqual({ value: '125', caret: 3 });
    expect(applyKey('12', end('12'), '.', 'decimal')).toEqual({ value: '12.', caret: 3 });
    expect(applyKey('12.5', end('12.5'), '.', 'decimal')).toBeNull();
    expect(applyKey('12.50', end('12.50'), '1', 'decimal')).toBeNull();
    expect(applyKey('1,25,000.5', end('1,25,000.5'), '0', 'decimal')?.value).toBe('1,25,000.50');
  });

  it('edits at the caret and deletes a selection', () => {
    expect(applyKey('1500', { start: 1, end: 1 }, '2', 'decimal')).toEqual({ value: '12500', caret: 2 });
    expect(applyKey('1500', { start: 1, end: 3 }, 'backspace', 'decimal')).toEqual({ value: '10', caret: 1 });
    expect(applyKey('15', end('15'), 'backspace', 'decimal')).toEqual({ value: '1', caret: 1 });
    expect(applyKey('15', { start: 0, end: 0 }, 'backspace', 'decimal')).toBeNull();
  });

  it('refuses a decimal point in whole-number fields and respects maxLength', () => {
    expect(applyKey('3', end('3'), '.', 'numeric')).toBeNull();
    expect(applyKey('99', end('99'), '1', 'numeric', 2)).toBeNull();
  });
});

function AmountForm() {
  const [amount, setAmount] = useState('');
  const [name, setName] = useState('');
  return (
    <MemoryRouter>
      <NumberKeypadHost>
        <CurrencyField
          label="Amount"
          value={amount}
          onValueChange={(text) => {
            setAmount(text);
          }}
        />
        <TextField
          label="Name"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
          }}
        />
        <output data-testid="amount">{amount}</output>
      </NumberKeypadHost>
    </MemoryRouter>
  );
}

describe('NumberKeypad', () => {
  it('opens for an amount field, types into it through the form, and closes with Done', async () => {
    const user = userEvent.setup();
    render(<AmountForm />);
    expect(screen.queryByRole('group', { name: 'Number keypad' })).not.toBeInTheDocument();

    await user.click(screen.getByLabelText('Amount'));
    const keypad = screen.getByRole('group', { name: 'Number keypad' });
    expect(keypad).toBeInTheDocument();

    for (const key of ['2', '5', '0', 'Decimal point', '5']) {
      await user.click(screen.getByRole('button', { name: key }));
    }
    expect(screen.getByTestId('amount')).toHaveTextContent('250.5');
    expect(screen.getByLabelText('Amount')).toHaveFocus();

    await user.click(screen.getByRole('button', { name: 'Delete' }));
    expect(screen.getByTestId('amount')).toHaveTextContent('250.');

    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.queryByRole('group', { name: 'Number keypad' })).not.toBeInTheDocument();
  });

  it('stays closed for text fields, which keep the system keyboard', async () => {
    const user = userEvent.setup();
    render(<AmountForm />);
    await user.click(screen.getByLabelText('Name'));
    expect(screen.queryByRole('group', { name: 'Number keypad' })).not.toBeInTheDocument();
    expect(screen.getByLabelText('Name')).not.toHaveAttribute('inputmode', 'none');
  });
});
