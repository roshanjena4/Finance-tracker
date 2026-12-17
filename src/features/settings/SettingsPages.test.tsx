import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { routes } from '@/app/router';
import { RecurringService } from '@/services/recurring-service';
import { makeStore } from '@/store/store';
import { createFinance } from '@/test-utils/finance';
import { UnlockedSecurity } from '@/test-utils/UnlockedSecurity';
import { todayLocal } from '@/utils/dates';

function renderAt(f: Awaited<ReturnType<typeof createFinance>>, path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <Provider store={makeStore()}>
      <UnlockedSecurity service={f.security}>
        <RouterProvider router={router} />
      </UnlockedSecurity>
    </Provider>,
  );
  return router;
}

describe('Settings › Payment methods', () => {
  it('groups methods in cards without repeated subtitles, and a switch hides one', async () => {
    const f = await createFinance();
    renderAt(f, '/settings/payment-methods');
    const upi = await screen.findByRole('region', { name: 'UPI apps' });
    const gpay = within(upi).getByRole('switch', { name: 'Google Pay' });
    expect(gpay).toHaveAttribute('aria-checked', 'true');
    const cards = screen.getByRole('region', { name: 'Cards & bank' });
    expect(within(cards).getByText('Debit card')).toBeInTheDocument();
    // The kind is not repeated under the name.
    expect(within(cards).getAllByText('Debit card')).toHaveLength(1);

    await userEvent.click(gpay);
    await vi.waitFor(async () => {
      expect((await f.methods.list()).find((m) => m.id === f.ids.gpay)?.isEnabled).toBe(false);
    });
    expect(screen.getByRole('button', { name: 'Add a payment method' })).toBeInTheDocument();
  });
});

describe('Settings › Recurring rules', () => {
  it('shows each rule in a card with its type, and pauses and resumes it', async () => {
    const f = await createFinance();
    const recurring = new RecurringService(f.db, f.platform.files);
    const id = await recurring.create({
      name: 'Room rent',
      type: 'expense',
      amount: 1_200_000,
      accountId: f.ids.sbi,
      toAccountId: null,
      categoryId: f.ids.food,
      paymentMethodId: f.ids.bankTransfer,
      frequency: 'monthly',
      every: 1,
      startDate: todayLocal(),
      endDate: null,
    });
    renderAt(f, '/settings/recurring');
    const list = await screen.findByRole('list', { name: 'Recurring rules' });
    expect(within(list).getByText('Expense')).toBeInTheDocument();
    expect(list).toHaveTextContent('\u2212₹12,000.00');
    const toggle = within(list).getByRole('switch', { name: 'Create entries' });
    await userEvent.click(toggle);
    await vi.waitFor(async () => {
      expect((await recurring.get(id))?.rule.isEnabled).toBe(false);
    });
    expect(await within(list).findByText('Paused: no new entries')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Add a recurring rule' })).toHaveAttribute(
      'href',
      '/settings/recurring/new',
    );
  });

  it('sets the schedule on one row: Every [− n +] [unit]', async () => {
    const f = await createFinance();
    renderAt(f, '/settings/recurring/new');
    const every = await screen.findByRole('spinbutton', { name: 'Every' });
    expect(every).toHaveAttribute('aria-valuenow', '1');
    await userEvent.click(screen.getByRole('button', { name: 'More every' }));
    expect(every).toHaveAttribute('aria-valuenow', '2');
    await userEvent.selectOptions(screen.getByLabelText('Repeat unit'), 'weekly');
    expect(screen.getByText('Every 2 weeks')).toBeInTheDocument();
  });
});

describe('Settings › About', () => {
  it('shows the version with the on-phone promise, and keeps the credits visible', async () => {
    const f = await createFinance();
    renderAt(f, '/settings/about');
    expect(await screen.findByText('Kept on this phone only')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Credits' })).toHaveTextContent('Skiper UI');
  });
});
