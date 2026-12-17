import { decideBackAction } from './use-android-back-button';

describe('decideBackAction', () => {
  it('closes an open overlay before anything else', () => {
    expect(decideBackAction('/settings', true, true)).toBe('overlay');
  });
  it('exits from Home', () => {
    expect(decideBackAction('/', false, false)).toBe('exit');
  });
  it('returns to Home from another tab root', () => {
    expect(decideBackAction('/wealth', false, true)).toBe('home');
    expect(decideBackAction('/settings', false, true)).toBe('home');
  });
  it('goes back in history from a pushed screen', () => {
    expect(decideBackAction('/settings/appearance', false, true)).toBe('history');
  });
  it('falls back to Home when there is no history', () => {
    expect(decideBackAction('/settings/about', false, false)).toBe('home');
  });
});
