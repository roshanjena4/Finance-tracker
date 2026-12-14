/**
 * Failed-unlock lockout (product decision, 14 December 2026): 5 free attempts, then waits of
 * 30 s, 1 min, 5 min, 15 min, and 1 hour for every attempt after that. A lockout only ever makes
 * the person wait; it never deletes data (MASTER_REQUIREMENTS §18).
 */
export const FREE_ATTEMPTS = 5;
const WAITS_MS = [30_000, 60_000, 300_000, 900_000, 3_600_000] as const;

export interface LockoutState {
  /** Consecutive wrong PINs since the last successful unlock. */
  failedAttempts: number;
  /** Epoch ms until which no attempt is accepted; null when not locked out. */
  lockedUntil: number | null;
  /** Epoch ms of the last wrong attempt; used to resist the clock being moved backwards. */
  lastFailureAt: number | null;
}

export const NO_LOCKOUT: LockoutState = { failedAttempts: 0, lockedUntil: null, lastFailureAt: null };

/** The wait imposed after the given number of consecutive failures. */
export function waitAfterFailures(failures: number): number {
  if (failures < FREE_ATTEMPTS) return 0;
  const index = Math.min(failures - FREE_ATTEMPTS, WAITS_MS.length - 1);
  return WAITS_MS[index] ?? 0;
}

/** Remaining wait in ms, or 0 when an attempt is allowed now. */
export function remainingWait(state: LockoutState, now: number): number {
  if (state.lockedUntil === null) return 0;
  // If the clock was moved backwards past the last failure, restart the full wait from now
  // rather than letting the wait be skipped.
  if (state.lastFailureAt !== null && now < state.lastFailureAt) {
    return waitAfterFailures(state.failedAttempts);
  }
  return Math.max(0, state.lockedUntil - now);
}

export function recordFailure(state: LockoutState, now: number): LockoutState {
  const failedAttempts = state.failedAttempts + 1;
  const wait = waitAfterFailures(failedAttempts);
  return { failedAttempts, lastFailureAt: now, lockedUntil: wait > 0 ? now + wait : null };
}

/** Attempts left before the next wait begins (0 once waits have started). */
export function attemptsBeforeWait(state: LockoutState): number {
  return Math.max(0, FREE_ATTEMPTS - state.failedAttempts);
}
