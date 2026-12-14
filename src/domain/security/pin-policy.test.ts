import { checkNewPin, isPinFormat } from './pin-policy';

describe('checkNewPin', () => {
  it.each([
    ['482913', null],
    ['120589', null],
    ['12345', 'length'],
    ['1234567', 'length'],
    ['12a456', 'digits'],
    ['000000', 'repeated'],
    ['777777', 'repeated'],
    ['123456', 'sequence'],
    ['456789', 'sequence'],
    ['987654', 'sequence'],
  ])('%s → %s', (pin, expected) => {
    expect(checkNewPin(pin)).toBe(expected);
  });
});

describe('isPinFormat', () => {
  it('accepts exactly six digits', () => {
    expect(isPinFormat('012345')).toBe(true);
    expect(isPinFormat('01234')).toBe(false);
    expect(isPinFormat('01234x')).toBe(false);
  });
});
