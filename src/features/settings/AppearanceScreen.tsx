import { SegmentedControl, type SegmentOption } from '@/components/common/SegmentedControl';
import { ThemeToggleIcon } from '@/components/ui/skiper/ThemeToggleIcon';
import { useThemeMode } from '@/hooks/use-theme-mode';
import type { ThemeMode } from '@/store/preferences-slice';

const OPTIONS: readonly SegmentOption<ThemeMode>[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

export function AppearanceScreen() {
  const { mode, resolved, setMode } = useThemeMode();

  return (
    <section aria-labelledby="theme-heading" className="grid gap-4 pt-2">
      <div className="flex items-center gap-3">
        <ThemeToggleIcon dark={resolved === 'dark'} className="size-8 text-ink" />
        <div>
          <h2 id="theme-heading" className="text-md">
            Theme
          </h2>
          <p className="text-sm text-muted">
            {mode === 'system'
              ? `Following your phone, now ${resolved}.`
              : `Always ${mode}, whatever your phone uses.`}
          </p>
        </div>
      </div>
      <SegmentedControl label="Theme" options={OPTIONS} value={mode} onChange={setMode} />
    </section>
  );
}
