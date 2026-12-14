import { render, screen } from '@testing-library/react';
import { AmountText } from './AmountText';

describe('AmountText', () => {
  it('shows income with a plus sign and speaks it in words', () => {
    const { container } = render(<AmountText value={4000000} kind="income" />);
    expect(container.textContent).toContain('+₹40,000.00');
    expect(screen.getByText('plus 40,000 rupees')).toBeInTheDocument();
  });

  it('shows an expense with a true minus sign even when given a positive magnitude', () => {
    const { container } = render(<AmountText value={50000} kind="expense" />);
    expect(container.textContent).toContain('\u2212₹500.00');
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
