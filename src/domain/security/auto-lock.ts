/**
 * Auto-lock. The privacy cover shows as soon as the app leaves the screen; the app locks if it stays
 * in the background for the chosen time (default 30 seconds; owner's decision, December 2026: the
 * person chooses Immediately, 30 seconds, 1 minute or 5 minutes). Closing the app always locks
 * it, because the unlocked state is held only in memory.
 */
export const AUTO_LOCK_AFTER_MS = 30_000;

export const AUTO_LOCK_OPTIONS = [
  { value: 0, label: 'Immediately' },
  { value: 30_000, label: '30 seconds' },
  { value: 60_000, label: '1 minute' },
  { value: 300_000, label: '5 minutes' },
] as const;

/** Only the offered choices are accepted; anything else falls back to the default. */
export function parseAutoLock(stored: string | null): number {
  const n = stored === null ? NaN : Number(stored);
  return AUTO_LOCK_OPTIONS.some((o) => o.value === n) ? n : AUTO_LOCK_AFTER_MS;
}

export function autoLockLabel(ms: number): string {
  return AUTO_LOCK_OPTIONS.find((o) => o.value === ms)?.label ?? '30 seconds';
}

export function shouldLockOnReturn(
  backgroundedAt: number | null,
  now: number,
  afterMs: number = AUTO_LOCK_AFTER_MS,
): boolean {
  if (backgroundedAt === null) return false;
  // A clock moved backwards cannot keep the app unlocked: treat it as a long absence.
  if (now < backgroundedAt) return true;
  return now - backgroundedAt >= afterMs;
}
