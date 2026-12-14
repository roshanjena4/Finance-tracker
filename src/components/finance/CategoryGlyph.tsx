import type { LucideIcon } from 'lucide-react';
import { createElement } from 'react';
import { cn } from '@/utils/cn';
import { iconFor } from './category-icon';

/** A category's icon in its colour on a soft tint. Decorative: the name is always shown beside it. */
export function CategoryGlyph({
  icon,
  color,
  size = 'md',
  override,
}: {
  icon: string | null;
  color: string | null;
  size?: 'md' | 'lg';
  override?: LucideIcon;
}) {
  const tone = color ? `var(--${color})` : 'var(--color-muted)';
  return (
    <span
      aria-hidden="true"
      className={cn('grid shrink-0 place-items-center rounded-pill', size === 'lg' ? 'size-12' : 'size-10')}
      style={{ color: tone, background: `color-mix(in oklab, ${tone} 16%, var(--color-paper-2))` }}
    >
      {createElement(override ?? iconFor(icon), { className: size === 'lg' ? 'size-6' : 'size-5' })}
    </span>
  );
}
