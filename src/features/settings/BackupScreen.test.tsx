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
      expect(f.platform.exports.saved).toHaveLength(1);
    });
    // Saved with the system Save screen, never handed to the share sheet.
    expect(f.platform.exports.shared).toHaveLength(0);
    const backup = f.platform.exports.saved[0];
    if (!backup) throw new Error('no backup');
    expect(backup.name).toMatch(/\.pfmbackup$/);
    // Encrypted: none of the data appears in the file.
    const asText = new TextDecoder('latin1').decode(backup.data);
    expect(asText).not.toContain('Food & Dining');
    expect(asText).not.toContain('Example');
    expect(await screen.findByText(/Backup saved to Downloads as .*\.pfmbackup/)).toBeInTheDocument();
    // The Backup card now says when the last one was made; the history sits in a collapsed card.
    expect(await screen.findByText(/^Last backup: .* · 0 transactions$/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Backup history/ }));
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

  it('saves nothing and says so when the Save screen is closed', async () => {
    const f = await createFinance();
    f.platform.exports.cancelSave = true;
    renderApp(f.security);
    await userEvent.click(await screen.findByRole('button', { name: 'Make a backup' }));
    expect(await screen.findByText('Backup not saved. Nothing was written.')).toBeInTheDocument();
    expect(f.platform.exports.saved).toHaveLength(0);
    expect(screen.getByText('No backup made on this phone yet')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Backup history/ })).not.toBeInTheDocument();
  });

  it('says plainly when a file is not a backup', async () => {
    const f = await createFinance();
    renderApp(f.security);
    await screen.findByRole('button', { name: 'Choose backup file' });
    const input = document.querySelector<HTMLInputElement>('input[type="file"]');
    if (!input) throw new Error('no file input');
    await userEvent.upload(input, new File(['hello'], 'notes.pfmbackup'));
    expect(await screen.findByText('This file is not a backup from this app.')).toBeInTheDocument();
  });
});
