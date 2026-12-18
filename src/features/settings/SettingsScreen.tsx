import {
  Bell,
  ChevronRight,
  CreditCard,
  DatabaseBackup,
  Info,
  Repeat,
  ShieldCheck,
  Tags,
  type LucideIcon,
} from 'lucide-react';
import { Link } from 'react-router';
import { SegmentedControl, type SegmentOption } from '@/components/common/SegmentedControl';
import { cardClass } from '@/components/common/Surface';
import { ThemeToggleButton2 } from '@/components/ui/skiper/ThemeToggleButton2';
import { useThemeMode } from '@/hooks/use-theme-mode';
import type { ThemeMode } from '@/store/preferences-slice';
import { cn } from '@/utils/cn';

interface SettingsLink {
  to: string;
  label: string;
  detail: string;
  icon: LucideIcon;
}

const GROUPS: readonly { title: string; links: readonly SettingsLink[] }[] = [
  {
    title: 'Money',
    links: [
      {
        to: '/settings/categories',
        label: 'Categories',
        detail: 'Names, icons, colours and order',
        icon: Tags,
      },
      {
        to: '/settings/payment-methods',
        label: 'Payment methods',
        detail: 'UPI apps, cards and bank',
        icon: CreditCard,
      },
      {
        to: '/settings/recurring',
        label: 'Recurring rules',
        detail: 'Salary, rent, bills and other repeats',
        icon: Repeat,
      },
      {
        to: '/notifications',
        label: 'Reminders & notifications',
        detail: 'Your reminders and what to be told about',
        icon: Bell,
      },
    ],
  },
  {
    title: 'Safety',
    links: [
      { to: '/settings/security', label: 'Security', detail: 'PIN and automatic lock', icon: ShieldCheck },
      {
        to: '/settings/backup',
        label: 'Backup & restore',
        detail: 'Encrypted backup file and restore',
        icon: DatabaseBackup,
      },
      { to: '/settings/about', label: 'About', detail: 'Version and credits', icon: Info },
    ],
  },
];

const THEMES: readonly SegmentOption<ThemeMode>[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

/** The theme switch lives right on the Settings list (owner's decision, December 2026). */
function ThemeCard() {
  const { mode, resolved, setMode } = useThemeMode();
  return (
    <section aria-labelledby="theme-heading" className={cn(cardClass, 'grid gap-3 p-4')}>
      <div className="flex items-center gap-3">
        <ThemeToggleButton2
          dark={resolved === 'dark'}
          className="size-11 shrink-0 p-2"
          onToggle={() => {
            setMode(resolved === 'dark' ? 'light' : 'dark');
          }}
        />
        <div className="min-w-0">
          <h2 id="theme-heading" className="font-medium">
            Theme
          </h2>
          <p className="text-sm text-muted">
            {mode === 'system' ? `Following your phone, now ${resolved}.` : `Always ${mode}.`}
          </p>
        </div>
      </div>
      <SegmentedControl label="Theme" options={THEMES} value={mode} onChange={setMode} />
    </section>
  );
}

export function SettingsScreen() {
  return (
    <div className="grid gap-5 pb-8">
      <ThemeCard />
      {GROUPS.map((group) => (
        <section key={group.title} aria-label={group.title} className="grid gap-2">
          <h2 className="px-1 text-sm font-medium text-muted">{group.title}</h2>
          <ul className={cn(cardClass, 'divide-y divide-rule px-2')}>
            {group.links.map(({ to, label, detail, icon: Icon }) => (
              <li key={to}>
                <Link
                  to={to}
                  className="grid min-h-[var(--row-2)] grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-inner px-2 transition-colors duration-[var(--dur-short)] hover:bg-paper-3 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus"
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
        </section>
      ))}
    </div>
  );
}
