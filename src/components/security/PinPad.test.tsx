import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PinPad } from './PinPad';

describe('PinPad', () => {
  it('uses the phone’s number keyboard and never shows the digits', () => {
    render(<PinPad label="PIN" onComplete={() => undefined} />);
    const input = screen.getByLabelText('PIN, 6 digits');
    expect(input).toHaveAttribute('inputmode', 'numeric');
    expect(input).toHaveAttribute('type', 'password');
    expect(input).toHaveAttribute('autocomplete', 'off');
    expect(input).toHaveFocus();
    expect(screen.queryByRole('group', { name: 'Number keypad' })).not.toBeInTheDocument();
  });

  it('takes digits only and completes once, at six', async () => {
    const onComplete = vi.fn();
    render(<PinPad label="PIN" onComplete={onComplete} />);
    const input = screen.getByLabelText('PIN, 6 digits');
    await userEvent.type(input, '48a29');
    expect(input).toHaveValue('4829');
    expect(onComplete).not.toHaveBeenCalled();
    await userEvent.type(input, '1399');
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onComplete).toHaveBeenCalledWith('482913');
  });

  it('is not focusable while disabled, for example during a lockout', () => {
    render(<PinPad label="PIN" disabled onComplete={() => undefined} />);
    expect(screen.getByLabelText('PIN, 6 digits')).toBeDisabled();
  });
});
