import { createBrowserRouter, Navigate, type RouteObject } from 'react-router';
import { AppShell } from '@/components/layout/AppShell';
import type { RouteMeta } from '@/constants/navigation';
import { AccountDetailScreen } from '@/features/accounts/AccountDetailScreen';
import { AccountFormScreen } from '@/features/accounts/AccountFormScreen';
import { LoanDetailScreen } from '@/features/loans/LoanDetailScreen';
import { LoanFormScreen } from '@/features/loans/LoanFormScreen';
import { BudgetFormScreen } from '@/features/budgets/BudgetFormScreen';
import { BudgetsScreen } from '@/features/budgets/BudgetsScreen';
import { PendingScreen } from '@/features/recurring/PendingScreen';
import { RecurringRuleDetailScreen } from '@/features/recurring/RecurringRuleDetailScreen';
import { RecurringRuleFormScreen } from '@/features/recurring/RecurringRuleFormScreen';
import { RecurringRulesScreen } from '@/features/recurring/RecurringRulesScreen';
import { ReminderFormScreen } from '@/features/reminders/ReminderFormScreen';
import { NotificationSettingsScreen } from '@/features/reminders/NotificationSettingsScreen';
import { CardDetailScreen } from '@/features/cards/CardDetailScreen';
import { EmiPlanFormScreen } from '@/features/cards/EmiPlanFormScreen';
import { StatementScreen } from '@/features/cards/StatementScreen';
import { CategoriesScreen } from '@/features/settings/CategoriesScreen';
import { PaymentMethodsScreen } from '@/features/settings/PaymentMethodsScreen';
import { TransactionDetailScreen } from '@/features/transactions/TransactionDetailScreen';
import { TransactionFormScreen } from '@/features/transactions/TransactionFormScreen';
import { HomeScreen } from '@/features/dashboard/HomeScreen';
import { EventFormScreen } from '@/features/investments/EventFormScreen';
import { InvestmentDetailScreen } from '@/features/investments/InvestmentDetailScreen';
import { InvestmentFormScreen } from '@/features/investments/InvestmentFormScreen';
import { IpoDetailScreen } from '@/features/investments/IpoDetailScreen';
import { IpoFormScreen } from '@/features/investments/IpoFormScreen';
import { NotFoundScreen } from '@/features/NotFoundScreen';
import { NotificationsScreen } from '@/features/notifications/NotificationsScreen';
import { AccountsRedirect, InvestmentsRedirect } from '@/features/wealth/LegacyRedirects';
import { WealthScreen } from '@/features/wealth/WealthScreen';
import { BorrowerScreen } from '@/features/lending/BorrowerScreen';
import { LendFormScreen } from '@/features/lending/LendFormScreen';
import { LentLoanScreen } from '@/features/lending/LentLoanScreen';
import { EmiDetailScreen } from '@/features/emi/EmiDetailScreen';
import { EmiFormScreen } from '@/features/emi/EmiFormScreen';
import { ReportsScreen } from '@/features/reports/ReportsScreen';
import { AboutScreen } from '@/features/settings/AboutScreen';
import { BackupScreen } from '@/features/settings/BackupScreen';
import { ChangePinScreen } from '@/features/settings/ChangePinScreen';
import { SecurityScreen } from '@/features/settings/SecurityScreen';
import { SettingsScreen } from '@/features/settings/SettingsScreen';
import { TransactionsScreen } from '@/features/transactions/TransactionsScreen';

const meta = (title: string, back = false): RouteMeta => ({ title, back });
// Report screens (charts, exports) load on first visit, keeping app start-up light.

export const routes: RouteObject[] = [
  {
    element: <AppShell />,
    children: [
      { index: true, element: <HomeScreen />, handle: meta('Home') },
      { path: 'transactions', element: <TransactionsScreen />, handle: meta('Transactions') },
      { path: 'transactions/new', element: <TransactionFormScreen />, handle: meta('New transaction', true) },
      { path: 'transactions/pending', element: <PendingScreen />, handle: meta('To review', true) },
      { path: 'transactions/:id', element: <TransactionDetailScreen />, handle: meta('Transaction', true) },
      {
        path: 'transactions/:id/edit',
        element: <TransactionFormScreen />,
        handle: meta('Edit transaction', true),
      },
      { path: 'wealth', element: <WealthScreen />, handle: meta('Wealth') },
      { path: 'accounts', element: <AccountsRedirect /> },
      { path: 'notifications', element: <NotificationsScreen />, handle: meta('Reminders', true) },
      {
        path: 'notifications/settings',
        element: <NotificationSettingsScreen />,
        handle: meta('Notification settings', true),
      },
      { path: 'accounts/new', element: <AccountFormScreen />, handle: meta('New account', true) },
      { path: 'accounts/:id', element: <AccountDetailScreen />, handle: meta('Account', true) },
      { path: 'accounts/:id/edit', element: <AccountFormScreen />, handle: meta('Edit account', true) },
      { path: 'loans/new', element: <LoanFormScreen />, handle: meta('New loan', true) },
      { path: 'loans/:id', element: <LoanDetailScreen />, handle: meta('Loan', true) },
      { path: 'lent/new', element: <LendFormScreen />, handle: meta('Lend money', true) },
      { path: 'lent/people/:id', element: <BorrowerScreen />, handle: meta('Person', true) },
      { path: 'lent/:id', element: <LentLoanScreen />, handle: meta('Loan given', true) },
      { path: 'emi/new', element: <EmiFormScreen />, handle: meta('Add EMI', true) },
      { path: 'emi/:id', element: <EmiDetailScreen />, handle: meta('EMI plan', true) },
      { path: 'cards/:id', element: <CardDetailScreen />, handle: meta('Credit card', true) },
      {
        path: 'cards/:id/statements/:statementId',
        element: <StatementScreen />,
        handle: meta('Statement', true),
      },
      { path: 'cards/:id/emi/new', element: <EmiPlanFormScreen />, handle: meta('Convert to EMI', true) },
      { path: 'investments', element: <InvestmentsRedirect /> },
      { path: 'investments/new', element: <InvestmentFormScreen />, handle: meta('New investment', true) },
      { path: 'investments/ipo/new', element: <IpoFormScreen />, handle: meta('New IPO application', true) },
      { path: 'investments/ipo/:id', element: <IpoDetailScreen />, handle: meta('IPO', true) },
      { path: 'investments/:id', element: <InvestmentDetailScreen />, handle: meta('Investment', true) },
      { path: 'investments/:id/event', element: <EventFormScreen />, handle: meta('Record', true) },
      { path: 'reports', element: <ReportsScreen />, handle: meta('Reports') },
      {
        path: 'reports/month',
        lazy: async () => ({
          Component: (await import('@/features/reports/MonthlyReportScreen')).MonthlyReportScreen,
        }),
        handle: meta('Monthly report', true),
      },
      {
        path: 'reports/analytics',
        lazy: async () => ({
          Component: (await import('@/features/reports/AnalyticsScreen')).AnalyticsScreen,
        }),
        handle: meta('Analytics', true),
      },
      {
        path: 'reports/compare',
        lazy: async () => ({ Component: (await import('@/features/reports/CompareScreen')).CompareScreen }),
        handle: meta('Compare months', true),
      },
      {
        path: 'reports/net-worth',
        lazy: async () => ({ Component: (await import('@/features/reports/NetWorthScreen')).NetWorthScreen }),
        handle: meta('Net worth', true),
      },
      {
        path: 'reports/export',
        lazy: async () => ({ Component: (await import('@/features/reports/ExportScreen')).ExportScreen }),
        handle: meta('Export', true),
      },
      { path: 'reports/budgets', element: <BudgetsScreen />, handle: meta('Budgets', true) },
      { path: 'reports/budgets/edit', element: <BudgetFormScreen />, handle: meta('Set budgets', true) },
      { path: 'settings', element: <SettingsScreen />, handle: meta('Settings') },
      { path: 'settings/appearance', element: <Navigate to="/settings" replace /> },
      { path: 'settings/categories', element: <CategoriesScreen />, handle: meta('Categories', true) },
      {
        path: 'settings/payment-methods',
        element: <PaymentMethodsScreen />,
        handle: meta('Payment methods', true),
      },
      {
        path: 'settings/recurring',
        element: <RecurringRulesScreen />,
        handle: meta('Recurring rules', true),
      },
      {
        path: 'settings/recurring/new',
        element: <RecurringRuleFormScreen />,
        handle: meta('New recurring rule', true),
      },
      {
        path: 'settings/recurring/:id',
        element: <RecurringRuleDetailScreen />,
        handle: meta('Recurring rule', true),
      },
      {
        path: 'settings/recurring/:id/edit',
        element: <RecurringRuleFormScreen />,
        handle: meta('Edit recurring rule', true),
      },
      { path: 'settings/reminders', element: <Navigate to="/notifications" replace /> },
      { path: 'settings/reminders/new', element: <ReminderFormScreen />, handle: meta('New reminder', true) },
      { path: 'settings/reminders/:id', element: <ReminderFormScreen />, handle: meta('Reminder', true) },
      { path: 'settings/backup', element: <BackupScreen />, handle: meta('Backup & restore', true) },
      { path: 'settings/security', element: <SecurityScreen />, handle: meta('Security', true) },
      {
        path: 'settings/security/change-pin',
        element: <ChangePinScreen />,
        handle: meta('Change PIN', true),
      },
      { path: 'settings/about', element: <AboutScreen />, handle: meta('About', true) },
      { path: '*', element: <NotFoundScreen />, handle: meta('Not found', true) },
    ],
  },
];

export function createAppRouter() {
  return createBrowserRouter(routes);
}
