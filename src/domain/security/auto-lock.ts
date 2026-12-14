/**
 * Auto-lock (product decision, 14 December 2026): the privacy cover shows as soon as the app
 * leaves the screen; the app locks if it stays in the background for 30 seconds or more.
 * Closing the app always locks it, because the unlocked state is held only in memory.
 */
export const AUTO_LOCK_AFTER_MS = 30_000;

export function shouldLockOnReturn(backgroundedAt: number | null, now: number): boolean {
  if (backgroundedAt === null) return false;
  // A clock moved backwards cannot keep the app unlocked: treat it as a long absence.
  if (now < backgroundedAt) return true;
  return now - backgroundedAt >= AUTO_LOCK_AFTER_MS;
}
