import { ShieldCheck } from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { Card } from '@/components/common/Surface';

const VERSION = import.meta.env.VITE_APP_VERSION ?? '0.1.0';

const CREDITS: readonly { name: string; detail: string }[] = [
  {
    name: 'Skiper UI',
    detail:
      'Theme reveal and toggle, squircle corners and smooth caret input, adapted from free components (skiper-ui.com). The theme toggle is adapted from toggles.dev by Alfie Jones.',
  },
  { name: 'Lucide', detail: 'Icons, ISC licence (lucide.dev)' },
  {
    name: 'Wix Madefor',
    detail: 'Display and Text typefaces, SIL Open Font Licence (also embedded in PDF exports)',
  },
  {
    name: 'Recharts, jsPDF, jspdf-autotable, write-excel-file',
    detail: 'Charts and report exports, MIT licence',
  },
];

/**
 * Settings › About: the version with the app's promise about your data, then the credits. The
 * credits stay visible, not folded away: Skiper UI's free licence requires the attribution.
 */
export function AboutScreen() {
  return (
    <div className="grid gap-4 pt-2 pb-8">
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span>
            <span className="block text-sm text-muted">Version</span>
            <span className="num block font-display text-lg">{VERSION}</span>
          </span>
          <Badge tone="income" icon={<ShieldCheck className="size-4" aria-hidden="true" />}>
            Kept on this phone only
          </Badge>
        </div>
        <p className="text-sm text-ink-2">
          Your data is encrypted and stays on this phone. Nothing is sent anywhere; backups and exports go
          only where you choose.
        </p>
      </Card>
      <Card title="Credits">
        <ul className="-my-2 divide-y divide-rule">
          {CREDITS.map((credit) => (
            <li key={credit.name} className="py-3">
              <span className="block font-medium">{credit.name}</span>
              <span className="block text-sm text-muted">{credit.detail}</span>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
