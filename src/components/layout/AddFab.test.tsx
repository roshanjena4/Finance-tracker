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

describe('the Add button follows the current tab', () => {
  it.each([
    ['/', 'Add transaction', '/transactions/new'],
    ['/transactions', 'Add transaction', '/transactions/new'],
    ['/accounts', 'Add account', '/accounts/new?kind=bank'],
    ['/accounts?kind=cash', 'Add cash', '/accounts/new?kind=cash'],
    ['/accounts?kind=credit_card', 'Add card', '/accounts/new?kind=credit_card'],
    ['/accounts?kind=loan', 'Add loan', '/loans/new'],
  ])('on %s it is "%s" and opens %s', async (path, label, target) => {
    await renderAt(path);
    expect(await screen.findByRole('link', { name: label })).toHaveAttribute('href', target);
  });

  it('follows a switch between account sections without leaving the tab', async () => {
    const router = await renderAt('/accounts');
    await screen.findByRole('link', { name: 'Add account' });
    await userEvent.click(screen.getByRole('tab', { name: 'Loans' }));
    expect(await screen.findByRole('link', { name: 'Add loan' })).toHaveAttribute('href', '/loans/new');
    expect(router.state.location.pathname).toBe('/accounts');
  });

  it('on Investments it asks what to add, IPO applications included', async () => {
    await renderAt('/investments');
    await userEvent.click(await screen.findByRole('button', { name: 'Add investment' }));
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
