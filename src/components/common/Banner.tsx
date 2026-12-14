import { CircleAlert, Clock, Info } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/utils/cn';

export type BannerTone = 'info' | 'warn' | 'error';

const tones: Record<BannerTone, { box: string; icon: string; Icon: typeof Info }> = {
  info: { box: 'bg-accent-tint', icon: 'text-accent-text', Icon: Info },
  warn: { box: 'bg-owed-tint', icon: 'text-owed-text', Icon: Clock },
  error: { box: 'bg-error-tint', icon: 'text-error', Icon: CircleAlert },
};

/**
 * A persistent, inline message. Set `live` only when the banner appears in response to
 * something the person did; banners present on load are not announced.
 */
export function Banner({
  tone,
  children,
  live = false,
}: {
  tone: BannerTone;
  children: ReactNode;
  live?: boolean;
}) {
  const { box, icon, Icon } = tones[tone];
  const role = live ? (tone === 'error' ? 'alert' : 'status') : undefined;
  return (
    <div
      role={role}
      className={cn('grid grid-cols-[auto_minmax(0,1fr)] gap-3 rounded-inner px-4 py-3 text-sm', box)}
    >
      <Icon className={cn('size-5', icon)} aria-hidden="true" />
      <div>{children}</div>
    </div>
  );
}
