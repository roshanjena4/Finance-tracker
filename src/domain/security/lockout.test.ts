import { NO_LOCKOUT, attemptsBeforeWait, recordFailure, remainingWait, waitAfterFailures } from './lockout';

describe('lockout schedule', () => {
  it('allows five free attempts, then waits 30 s, 1 min, 5 min, 15 min, then 1 hour', () => {
    expect([1, 2, 3, 4].map(waitAfterFailures)).toEqual([0, 0, 0, 0]);
    expect([5, 6, 7, 8, 9, 10, 50].map(waitAfterFailures)).toEqual([
      30_000, 60_000, 300_000, 900_000, 3_600_000, 3_600_000, 3_600_000,
    ]);
  });

  it('counts down and reports attempts left', () => {
    let state = NO_LOCKOUT;
    for (let i = 0; i < 4; i += 1) state = recordFailure(state, 1_000);
    expect(attemptsBeforeWait(state)).toBe(1);
    expect(remainingWait(state, 1_000)).toBe(0);
    state = recordFailure(state, 1_000);
    expect(attemptsBeforeWait(state)).toBe(0);
    expect(remainingWait(state, 1_000)).toBe(30_000);
    expect(remainingWait(state, 21_000)).toBe(10_000);
    expect(remainingWait(state, 31_000)).toBe(0);
  });

  it('does not let a clock moved backwards skip the wait', () => {
    let state = NO_LOCKOUT;
    for (let i = 0; i < 6; i += 1) state = recordFailure(state, 100_000);
    expect(remainingWait(state, 50_000)).toBe(60_000);
  });
});
