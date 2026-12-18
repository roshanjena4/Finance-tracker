import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { routes } from '@/app/router';
import { RecurringService } from '@/services/recurring-service';
import { makeStore } from '@/store/store';
import { createFinance } from '@/test-utils/finance';
import { UnlockedSecurity } from '@/test-utils/UnlockedSecurity';
import { formatDate, todayLocal } from '@/utils/dates';

describe('recurring rule detail', () => {
  it('shows a hero with the next entry, a schedule card and tappable recent entries; Edit and Delete in the header', async () => {
    const f = await createFinance();
    const recurring = new RecurringService(f.db, f.platform.files);
    const ruleId = await recurring.create({
      name: 'Room rent',
      type: 'income',
      amount: 200_000,
      accountId: f.ids.sbi,
      toAccountId: null,
      categoryId: f.ids.income,
      paymentMethodId: f.ids.bankTransfer,
      frequency: 'monthly',
      every: 1,
      startDate: '2026-01-01',
      endDate: null,
    });
    await recurring.generate(todayLocal());
    const [first] = await recurring.pendingList();
    if (!first) throw new Error('no entry');
    await recurring.confirm(first.id);
    const rule = (await recurring.get(ruleId))?.rule;

    const router = createMemoryRouter(routes, {
      initialEntries: ['/settings/recurring', `/settings/recurring/${String(ruleId)}`],
      initialIndex: 1,
    });
    render(
      <Provider store={makeStore()}>
        <UnlockedSecurity service={f.security}>
          <RouterProvider router={router} />
        </UnlockedSecurity>
      </Provider>,
    );

    const hero = await screen.findByRole('region', { name: 'Rule' });
    expect(hero).toHaveTextContent('Room rent');
    expect(hero).toHaveTextContent('+₹2,000.00');
    expect(hero).toHaveTextContent(`Next entry${rule?.nextDue ? formatDate(rule.nextDue) : ''}`);
    expect(within(hero).getByRole('switch', { name: 'Create entries' })).toBeChecked();
    expect(screen.getByRole('region', { name: 'Schedule' })).toHaveTextContent('RepeatsEvery month');

    const entries = screen.getByRole('list', { name: 'Recent entries' });
    const opened = within(entries).getAllByRole('link', { name: /open the transaction$/ })[0];
    if (!opened) throw new Error('no entry link');
    expect(opened.getAttribute('href')).toMatch(/^\/transactions\/\d+$/);

    await userEvent.click(await screen.findByRole('button', { name: 'More actions' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Delete rule' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Delete Room rent?' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(await recurring.get(ruleId)).not.toBeNull();

    await userEvent.click(screen.getByRole('button', { name: 'Edit rule' }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(`/settings/recurring/${String(ruleId)}/edit`);
    });
  });
});
