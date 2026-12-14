import { cn } from './cn';

describe('cn', () => {
  it('keeps a token size and a token colour together', () => {
    expect(cn('text-figure', 'text-expense')).toBe('text-figure text-expense');
    expect(cn('text-lg', 'text-muted')).toBe('text-lg text-muted');
  });
  it('still resolves real conflicts', () => {
    expect(cn('text-sm', 'text-lg')).toBe('text-lg');
    expect(cn('text-ink', 'text-muted')).toBe('text-muted');
    expect(cn('rounded-card', 'rounded-pill')).toBe('rounded-pill');
  });
});
