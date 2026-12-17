import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { routes } from '@/app/router';
import { makeStore } from '@/store/store';
import { createFinance } from '@/test-utils/finance';
import { UnlockedSecurity } from '@/test-utils/UnlockedSecurity';

async function renderAt(path: string) {
  const f = await createFinance();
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

describe('the Add button: one "+" that adds what the current screen is about', () => {
  it.each([
    ['/', 'Add a transaction', '/transactions/new'],
    ['/transactions', 'Add a transaction', '/transactions/new'],
    ['/wealth', 'Add a bank account', '/accounts/new?kind=bank'],
    ['/wealth?tab=cash', 'Add a cash account', '/accounts/new?kind=cash'],
    ['/wealth?tab=cards', 'Add a credit card', '/accounts/new?kind=credit_card'],
    ['/wealth?tab=loans', 'Add a loan', '/loans/new'],
  ])('on %s it is "%s" and opens %s', async (path, label, target) => {
    await renderAt(path);
    const fab = await screen.findByRole('link', { name: label });
    expect(fab).toHaveAttribute('href', target);
    expect(fab).toHaveTextContent(''); // icon only
  });

  it('follows a switch between Wealth sections without leaving the tab', async () => {
    const router = await renderAt('/wealth');
    await screen.findByRole('link', { name: 'Add a bank account' });
    await userEvent.click(screen.getByRole('tab', { name: 'Loans' }));
    expect(await screen.findByRole('link', { name: 'Add a loan' })).toHaveAttribute('href', '/loans/new');
    expect(router.state.location.pathname).toBe('/wealth');
  });

  it('on Investments it asks what to add, IPO applications included', async () => {
    await renderAt('/wealth?tab=investments');
    await userEvent.click(await screen.findByRole('button', { name: 'Add an investment or IPO' }));
    const sheet = await screen.findByRole('dialog', { name: 'What are you adding?' });
    expect(within(sheet).getByRole('link', { name: 'IPO application' })).toHaveAttribute(
      'href',
      '/investments/ipo/new',
    );
  });

  it('is not shown on Reports, which creates nothing', async () => {
    await renderAt('/reports');
    await screen.findAllByRole('link');
    expect(screen.queryByRole('link', { name: /^Add/ })).not.toBeInTheDocument();
  });
});
