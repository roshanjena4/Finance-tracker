import { ChartColumn, House, Landmark, ReceiptText, Settings, type LucideIcon } from 'lucide-react';

export interface TabDestination {
  path: string;
  label: string;
  icon: LucideIcon;
}

/**
 * The five main destinations (owner's decision, December 2026: Accounts and Investments became
 * Wealth, and Settings became a tab; the header keeps only the notifications bell).
 */
export const TABS: readonly TabDestination[] = [
  { path: '/', label: 'Home', icon: House },
  { path: '/transactions', label: 'Transactions', icon: ReceiptText },
  { path: '/wealth', label: 'Wealth', icon: Landmark },
  { path: '/reports', label: 'Reports', icon: ChartColumn },
  { path: '/settings', label: 'Settings', icon: Settings },
];

/** Wealth's inner tabs, in swipe order. */
export const WEALTH_TABS = [
  { value: 'bank', label: 'Bank' },
  { value: 'cash', label: 'Cash' },
  { value: 'cards', label: 'Cards' },
  { value: 'loans', label: 'Loans' },
  { value: 'emi', label: 'EMI' },
  { value: 'investments', label: 'Investments' },
  { value: 'lent', label: 'Lent' },
] as const;
export type WealthTab = (typeof WEALTH_TABS)[number]['value'];

export function isWealthTab(value: string | null): value is WealthTab {
  return WEALTH_TABS.some((t) => t.value === value);
}

/** The Wealth address for an inner tab. */
export function wealthPath(tab: WealthTab): string {
  return tab === 'bank' ? '/wealth' : `/wealth?tab=${tab}`;
}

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

/** Sections that live under the Wealth tab. */
const WEALTH_SEGMENTS = new Set(['wealth', 'accounts', 'cards', 'loans', 'investments', 'lent', 'emi']);

/** The tab a path belongs to: its first segment ("/accounts/12" belongs to Wealth). */
export function tabForPath(pathname: string): string | undefined {
  if (pathname === '/') return '/';
  const segment = pathname.split('/')[1] ?? '';
  const first = WEALTH_SEGMENTS.has(segment) ? '/wealth' : `/${segment}`;
  return TABS.find((tab) => tab.path === first)?.path;
}
