import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { handleBackInOverlay } from '@/app/back-stack';
import { BottomSheet, ConfirmDialog } from './Overlay';

describe('ConfirmDialog', () => {
  it('names the consequence and the verb, and confirms or cancels', async () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(
      <ConfirmDialog
        open
        title="Delete this transaction?"
        confirmLabel="Delete transaction"
        destructive
        onConfirm={onConfirm}
        onCancel={onCancel}
      >
        Your balance goes back up by ₹500.00.
      </ConfirmDialog>,
    );
    const dialog = screen.getByRole('alertdialog', { name: 'Delete this transaction?' });
    expect(dialog).toHaveAccessibleDescription('Your balance goes back up by ₹500.00.');
    await userEvent.click(screen.getByRole('button', { name: 'Delete transaction' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});

describe('BottomSheet', () => {
  it('closes on Android back while open', () => {
    const onClose = vi.fn();
    const { rerender } = render(
      <BottomSheet open title="Choose an account" onClose={onClose}>
        <p>List</p>
      </BottomSheet>,
    );
    expect(handleBackInOverlay()).toBe(true);
    expect(onClose).toHaveBeenCalledTimes(1);
    rerender(
      <BottomSheet open={false} title="Choose an account" onClose={onClose}>
        <p>List</p>
      </BottomSheet>,
    );
    expect(handleBackInOverlay()).toBe(false);
  });
});
