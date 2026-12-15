import { render, screen } from '@testing-library/react';
import { AmountText } from './AmountText';

describe('AmountText', () => {
  it('shows income in the income colour without a plus sign, but still speaks it as plus', () => {
    const { container } = render(<AmountText value={4000000} kind="income" />);
    expect(container.querySelector('[aria-hidden="true"]')?.textContent).toBe('₹40,000.00');
    expect(container.firstElementChild).toHaveClass('text-income');
    expect(screen.getByText('plus 40,000 rupees')).toBeInTheDocument();
  });

  it('shows an expense in the expense colour without a minus sign, but still speaks it as minus', () => {
    const { container } = render(<AmountText value={50000} kind="expense" />);
    expect(container.querySelector('[aria-hidden="true"]')?.textContent).toBe('₹500.00');
    expect(container.firstElementChild).toHaveClass('text-expense');
    expect(screen.getByText('minus 500 rupees')).toBeInTheDocument();
  });

  it('shows a transfer without a sign', () => {
    const { container } = render(<AmountText value={-500000} kind="transfer" />);
    expect(container.textContent).toContain('₹5,000.00');
    expect(container.textContent).not.toContain('\u2212₹');
  });

  it('shows a negative balance with a minus sign', () => {
    const { container } = render(<AmountText value={-6000000} />);
    expect(container.textContent).toContain('\u2212₹60,000.00');
  });
});
