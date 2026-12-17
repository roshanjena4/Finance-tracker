import { AUTO_LOCK_AFTER_MS, shouldLockOnReturn } from './auto-lock';

describe('shouldLockOnReturn', () => {
  it('locks after 30 seconds in the background, not before', () => {
    expect(AUTO_LOCK_AFTER_MS).toBe(30_000);
    expect(shouldLockOnReturn(1_000, 30_999)).toBe(false);
    expect(shouldLockOnReturn(1_000, 31_000)).toBe(true);
  });
  it('does nothing if the app never went to the background', () => {
    expect(shouldLockOnReturn(null, 99_999)).toBe(false);
  });
  it('locks if the clock went backwards', () => {
    expect(shouldLockOnReturn(50_000, 10_000)).toBe(true);
  });
});

describe('chosen auto-lock time', () => {
  it('locks on return after the chosen time; "Immediately" locks on any absence', async () => {
    const { shouldLockOnReturn, parseAutoLock } = await import('./auto-lock');
    expect(shouldLockOnReturn(1_000, 1_000 + 59_999, 60_000)).toBe(false);
    expect(shouldLockOnReturn(1_000, 1_000 + 60_000, 60_000)).toBe(true);
    expect(shouldLockOnReturn(1_000, 1_000, 0)).toBe(true);
    // Only the offered choices are read back; anything else is the 30-second default.
    expect(parseAutoLock('300000')).toBe(300_000);
    expect(parseAutoLock('0')).toBe(0);
    expect(parseAutoLock('12345')).toBe(30_000);
    expect(parseAutoLock(null)).toBe(30_000);
  });
});
