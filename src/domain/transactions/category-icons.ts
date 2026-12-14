/**
 * Icons a category may use: a curated set of Lucide icon names (UI_DESIGN_GUIDELINES §18).
 * The UI maps each name to its component; the database stores the name.
 */
export const CATEGORY_ICONS = [
  'banknote',
  'briefcase',
  'gift',
  'piggy-bank',
  'house',
  'zap',
  'droplet',
  'wifi',
  'smartphone',
  'utensils',
  'coffee',
  'shopping-cart',
  'car',
  'bus',
  'fuel',
  'train-front',
  'plane',
  'shopping-bag',
  'shirt',
  'scissors',
  'heart-pulse',
  'pill',
  'graduation-cap',
  'baby',
  'users',
  'dog',
  'film',
  'music',
  'dumbbell',
  'landmark',
  'receipt',
  'shield',
  'trending-up',
  'gem',
  'wrench',
  'book-open',
  'gamepad-2',
  'circle-dot',
] as const;

export type CategoryIcon = (typeof CATEGORY_ICONS)[number];

export function isCategoryIcon(value: string): value is CategoryIcon {
  return (CATEGORY_ICONS as readonly string[]).includes(value);
}
