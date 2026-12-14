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
