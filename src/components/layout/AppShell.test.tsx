import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { routes } from '@/app/router';
import { makeStore } from '@/store/store';

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <Provider store={makeStore()}>
      <RouterProvider router={router} />
    </Provider>,
  );
  return router;
}

describe('AppShell', () => {
  it('shows the five destinations and marks the current one', () => {
    renderAt('/accounts');
    const navs = screen.getAllByRole('navigation', { name: 'Main' });
    expect(navs).toHaveLength(2); // bottom bar and rail; CSS shows one per width
    const [bar] = navs;
    if (!bar) throw new Error('missing nav');
    const links = bar.querySelectorAll('a');
    expect([...links].map((a) => a.textContent)).toEqual([
      'Home',
      'Transactions',
      'Accounts',
      'Investments',
      'Reports',
    ]);
    expect(bar.querySelector('[aria-current="page"]')?.textContent).toBe('Accounts');
    expect(screen.getByRole('heading', { level: 1, name: 'Accounts' })).toBeInTheDocument();
  });

  it('opens Settings from the top bar and shows a back arrow there', async () => {
    const router = renderAt('/');
    await userEvent.click(screen.getByRole('button', { name: 'Settings' }));
    expect(router.state.location.pathname).toBe('/settings');
    expect(screen.getByRole('heading', { level: 1, name: 'Settings' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Back' })).toBeInTheDocument();
  });

  it('says plainly when a destination is not built yet', () => {
    renderAt('/transactions');
    expect(screen.getByRole('heading', { name: 'Transactions are not built yet' })).toBeInTheDocument();
  });
});
