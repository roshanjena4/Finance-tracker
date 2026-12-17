import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { routes } from '@/app/router';
import { ReminderService } from '@/services/reminder-service';
import { makeStore } from '@/store/store';
import { createFinance } from '@/test-utils/finance';
import { UnlockedSecurity } from '@/test-utils/UnlockedSecurity';

describe('reminders: Mark done asks first', () => {
  it('Cancel changes nothing; Mark done completes the reminder once', async () => {
    const f = await createFinance();
    const reminders = new ReminderService(f.db);
    const id = await reminders.create({
      title: 'Pay school fees',
      dueDate: '2026-12-20',
      repeat: 'none',
      daysBefore: 0,
    });
    render(
      <Provider store={makeStore()}>
        <UnlockedSecurity service={f.security}>
          <RouterProvider router={createMemoryRouter(routes, { initialEntries: ['/settings/reminders'] })} />
        </UnlockedSecurity>
      </Provider>,
    );
    await userEvent.click(await screen.findByRole('button', { name: 'Mark Pay school fees done' }));
    let dialog = await screen.findByRole('alertdialog', { name: 'Mark “Pay school fees” done?' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect((await reminders.get(id))?.completedAt).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: 'Mark Pay school fees done' }));
    dialog = await screen.findByRole('alertdialog', { name: 'Mark “Pay school fees” done?' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Mark done' }));
    await vi.waitFor(async () => {
      expect((await reminders.get(id))?.completedAt).not.toBeNull();
    });
  });
});
