import { ChartColumn, House, Landmark, ReceiptText, TrendingUp, type LucideIcon } from 'lucide-react';

export interface TabDestination {
  path: string;
  label: string;
  icon: LucideIcon;
}

/** The five main destinations (MASTER_REQUIREMENTS §22; Settings opens from the top bar). */
export const TABS: readonly TabDestination[] = [
  { path: '/', label: 'Home', icon: House },
  { path: '/transactions', label: 'Transactions', icon: ReceiptText },
  { path: '/accounts', label: 'Accounts', icon: Landmark },
  { path: '/investments', label: 'Investments', icon: TrendingUp },
  { path: '/reports', label: 'Reports', icon: ChartColumn },
];

/** Metadata each route declares in its `handle`. */
export interface RouteMeta {
  title: string;
  /** A pushed screen shows a back arrow instead of being a tab root. */
  back?: boolean;
}

export function isRouteMeta(value: unknown): value is RouteMeta {
  return (
    typeof value === 'object' && value !== null && typeof (value as { title?: unknown }).title === 'string'
  );
}

/** The tab a path belongs to: its first segment ("/accounts/12" belongs to "/accounts"). */
export function tabForPath(pathname: string): string | undefined {
  if (pathname === '/') return '/';
  const segment = pathname.split('/')[1] ?? '';
  // Card screens live under the Accounts tab.
  const first = segment === 'cards' ? '/accounts' : `/${segment}`;
  return TABS.find((tab) => tab.path === first)?.path;
}
