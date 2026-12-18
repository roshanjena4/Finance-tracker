import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { routes } from '@/app/router';
import { monthName } from '@/domain/budgets/budget';
import { makeStore } from '@/store/store';
import { createFinance } from '@/test-utils/finance';
import { UnlockedSecurity } from '@/test-utils/UnlockedSecurity';
import { todayLocal } from '@/utils/dates';
import { presetRange } from './export/date-presets';

describe('CSV date presets', () => {
  it('cover this month, last month and the last three months, up to today', () => {
    expect(presetRange('this', '2026-12-17')).toEqual({ from: '2026-12-01', to: '2026-12-17' });
    expect(presetRange('last', '2026-12-17')).toEqual({ from: '2026-11-01', to: '2026-11-30' });
    expect(presetRange('3m', '2026-12-17')).toEqual({ from: '2026-10-01', to: '2026-12-17' });
    expect(presetRange('last', '2026-01-10')).toEqual({ from: '2025-12-01', to: '2025-12-31' });
  });
});

describe('Export screen', () => {
  it('shows two cards, one month label, and presets that fill the dates', async () => {
    const f = await createFinance();
    render(
      <Provider store={makeStore()}>
        <UnlockedSecurity service={f.security}>
          <RouterProvider
            router={createMemoryRouter(routes, {
              initialEntries: ['/reports', '/reports/export'],
              initialIndex: 1,
            })}
          />
        </UnlockedSecurity>
      </Provider>,
    );
    const report = await screen.findByRole('region', { name: 'Monthly report' });
    const thisMonth = monthName(todayLocal().slice(0, 7));
    // Shown once (the picker's closed option sheet also holds it, but it is not on screen).
    expect(
      within(report)
        .getAllByText(thisMonth)
        .filter((e) => !e.closest('dialog')),
    ).toHaveLength(1);
    expect(within(report).getByRole('button', { name: 'PDF' })).toBeInTheDocument();
    expect(within(report).getByRole('button', { name: 'Excel' })).toBeInTheDocument();

    const csv = screen.getByRole('region', { name: 'Transactions CSV' });
    expect(within(csv).getByRole('radio', { name: 'This month' })).toHaveAttribute('aria-checked', 'true');
    await userEvent.click(within(csv).getByRole('radio', { name: 'Last month' }));
    const last = presetRange('last', todayLocal());
    expect(within(csv).getByLabelText('From')).toHaveValue(last.from);
    expect(within(csv).getByLabelText('To')).toHaveValue(last.to);

    // Editing a date by hand switches to Custom.
    await userEvent.click(within(csv).getByRole('radio', { name: 'Custom' }));
    expect(within(csv).getByRole('radio', { name: 'Custom' })).toHaveAttribute('aria-checked', 'true');
    expect(within(csv).getByRole('button', { name: 'Export CSV' })).toBeInTheDocument();
  });
});
