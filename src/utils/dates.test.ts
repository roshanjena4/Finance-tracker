import { dayHeading, formatDate } from './dates';

describe('dates', () => {
  it('formats and groups', () => {
    expect(formatDate('2026-12-14')).toBe('14 Dec 2026');
    expect(dayHeading('2026-12-14', '2026-12-14')).toBe('Today');
    expect(dayHeading('2026-12-13', '2026-12-14')).toBe('Yesterday');
    expect(dayHeading('2026-12-01', '2026-12-14')).toBe('Tuesday, 1 December');
    expect(dayHeading('2025-06-01', '2026-12-14')).toBe('1 June 2025');
  });
});
