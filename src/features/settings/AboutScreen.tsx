const VERSION = import.meta.env.VITE_APP_VERSION ?? '0.1.0';

const CREDITS: readonly { name: string; detail: string }[] = [
  { name: 'Skiper UI', detail: 'Theme transition and toggle, adapted from free components (skiper-ui.com)' },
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

export function AboutScreen() {
  return (
    <div className="grid gap-8 pt-2">
      <dl className="grid gap-0 divide-y divide-rule">
        <div className="flex min-h-[var(--row-1)] items-center justify-between gap-4">
          <dt className="text-ink-2">Version</dt>
          <dd className="num">{VERSION}</dd>
        </div>
        <div className="flex min-h-[var(--row-1)] items-center justify-between gap-4">
          <dt className="text-ink-2">Your data</dt>
          <dd className="text-right">Kept on this phone only</dd>
        </div>
      </dl>
      <section aria-labelledby="credits-heading" className="grid gap-2">
        <h2 id="credits-heading" className="text-md">
          Credits
        </h2>
        <ul className="divide-y divide-rule">
          {CREDITS.map((credit) => (
            <li key={credit.name} className="py-3">
              <span className="block font-medium">{credit.name}</span>
              <span className="block text-sm text-muted">{credit.detail}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
