import { createBrowserRouter, type RouteObject } from 'react-router';
import { AppShell } from '@/components/layout/AppShell';
import type { RouteMeta } from '@/constants/navigation';
import { AccountsScreen } from '@/features/accounts/AccountsScreen';
import { HomeScreen } from '@/features/dashboard/HomeScreen';
import { InvestmentsScreen } from '@/features/investments/InvestmentsScreen';
import { NotFoundScreen } from '@/features/NotFoundScreen';
import { ReportsScreen } from '@/features/reports/ReportsScreen';
import { AboutScreen } from '@/features/settings/AboutScreen';
import { AppearanceScreen } from '@/features/settings/AppearanceScreen';
import { SettingsScreen } from '@/features/settings/SettingsScreen';
import { TransactionsScreen } from '@/features/transactions/TransactionsScreen';

const meta = (title: string, back = false): RouteMeta => ({ title, back });

export const routes: RouteObject[] = [
  {
    element: <AppShell />,
    children: [
      { index: true, element: <HomeScreen />, handle: meta('Home') },
      { path: 'transactions', element: <TransactionsScreen />, handle: meta('Transactions') },
      { path: 'accounts', element: <AccountsScreen />, handle: meta('Accounts') },
      { path: 'investments', element: <InvestmentsScreen />, handle: meta('Investments') },
      { path: 'reports', element: <ReportsScreen />, handle: meta('Reports') },
      { path: 'settings', element: <SettingsScreen />, handle: meta('Settings', true) },
      { path: 'settings/appearance', element: <AppearanceScreen />, handle: meta('Appearance', true) },
      { path: 'settings/about', element: <AboutScreen />, handle: meta('About', true) },
      { path: '*', element: <NotFoundScreen />, handle: meta('Not found', true) },
    ],
  },
];

export function createAppRouter() {
  return createBrowserRouter(routes);
}
