import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { routes } from '@/app/router';
import type { SecurityService } from '@/services/security-service';
import { makeStore } from '@/store/store';
import { balanceOf, createFinance } from '@/test-utils/finance';
import { UnlockedSecurity } from '@/test-utils/UnlockedSecurity';

function renderApp(service: SecurityService) {
  render(
    <Provider store={makeStore()}>
      <UnlockedSecurity service={service}>
        <RouterProvider router={createMemoryRouter(routes, { initialEntries: ['/settings/backup'] })} />
      </UnlockedSecurity>
    </Provider>,
  );
}

describe('backup and restore screen', () => {
  it('makes a backup, then restores it after two clear steps', async () => {
    const f = await createFinance(); // SBI ₹50,000
    renderApp(f.security);
    await userEvent.click(await screen.findByRole('button', { name: 'Make a backup' }));
    await waitFor(() => {
      expect(f.platform.exports.shared).toHaveLength(1);
    });
    const backup = f.platform.exports.shared[0];
    if (!backup) throw new Error('no backup');
    expect(backup.name).toMatch(/\.pfmbackup$/);
    expect(await screen.findByText('Backup made')).toBeInTheDocument();

    // Spend after the backup; the restore must bring the old balance back.
    await f.transactions.create({
      type: 'expense',
      date: '2026-12-10',
      amount: 1_000_000,
      accountId: f.ids.sbi,
      categoryId: f.ids.food,
      paymentMethodId: f.ids.gpay,
    });
    expect(await balanceOf(f, f.ids.sbi)).toBe(4_000_000);

    const input = document.querySelector<HTMLInputElement>('input[type="file"]');
    if (!input) throw new Error('no file input');
    await userEvent.upload(input, new File([backup.data], backup.name, { type: 'application/octet-stream' }));
    expect(await screen.findByText(/It holds 0 transactions, 3 accounts, 0 attachments/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Restore this backup' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('Replace all data on this phone?');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Replace my data' }));
    await waitFor(async () => {
      expect(await balanceOf(f, f.ids.sbi)).toBe(5_000_000);
    });
    expect(await screen.findByRole('button', { name: 'Undo the last restore' })).toBeInTheDocument();
  });

  it('says plainly when a file is not a backup', async () => {
    const f = await createFinance();
    renderApp(f.security);
    await screen.findByRole('button', { name: 'Choose a backup file' });
    const input = document.querySelector<HTMLInputElement>('input[type="file"]');
    if (!input) throw new Error('no file input');
    await userEvent.upload(input, new File(['hello'], 'notes.pfmbackup'));
    expect(await screen.findByText('This file is not a backup from this app.')).toBeInTheDocument();
  });
});
