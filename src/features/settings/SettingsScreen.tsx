import {
  Bell,
  ChevronRight,
  CreditCard,
  DatabaseBackup,
  Info,
  Palette,
  Repeat,
  ShieldCheck,
  Tags,
  type LucideIcon,
} from 'lucide-react';
import { Link } from 'react-router';

interface SettingsLink {
  to: string;
  label: string;
  detail: string;
  icon: LucideIcon;
}

/** Only sections that exist are listed; the rest are added with their phases. */
const LINKS: readonly SettingsLink[] = [
  { to: '/settings/categories', label: 'Categories', detail: 'Names, icons, colours and order', icon: Tags },
  {
    to: '/settings/payment-methods',
    label: 'Payment methods',
    detail: 'UPI apps, cards and linked accounts',
    icon: CreditCard,
  },
  {
    to: '/settings/recurring',
    label: 'Recurring rules',
    detail: 'Salary, rent, bills and other repeating entries',
    icon: Repeat,
  },
  {
    to: '/settings/reminders',
    label: 'Reminders & notifications',
    detail: 'Card dues, entries to review, budgets, your reminders',
    icon: Bell,
  },
  {
    to: '/settings/security',
    label: 'Security',
    detail: 'PIN, automatic lock and encryption',
    icon: ShieldCheck,
  },
  {
    to: '/settings/backup',
    label: 'Backup & restore',
    detail: 'Encrypted backup file, restore and history',
    icon: DatabaseBackup,
  },
  {
    to: '/settings/appearance',
    label: 'Appearance',
    detail: 'Light, dark or follow the system',
    icon: Palette,
  },
  { to: '/settings/about', label: 'About', detail: 'Version and credits', icon: Info },
];

export function SettingsScreen() {
  return (
    <ul className="divide-y divide-rule">
      {LINKS.map(({ to, label, detail, icon: Icon }) => (
        <li key={to}>
          <Link
            to={to}
            className="-mx-2 grid min-h-[var(--row-2)] grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-inner px-2 transition-colors duration-[var(--dur-short)] hover:bg-paper-3 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus"
          >
            <span className="grid size-10 place-items-center rounded-pill bg-paper-3 text-ink-2">
              <Icon className="size-5" aria-hidden="true" />
            </span>
            <span className="min-w-0">
              <span className="block font-medium">{label}</span>
              <span className="block truncate text-sm text-muted">{detail}</span>
            </span>
            <ChevronRight className="size-5 text-muted" aria-hidden="true" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
