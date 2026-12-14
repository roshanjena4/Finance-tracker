import { currencyErrorMessage, regroupRupees } from './currency-input';

describe('regroupRupees', () => {
  it('regroups valid amounts the Indian way with two decimals', () => {
    expect(regroupRupees('125000.5')).toBe('1,25,000.50');
    expect(regroupRupees('0.75')).toBe('0.75');
  });
  it('leaves invalid text untouched so the person can fix it', () => {
    expect(regroupRupees('12.345')).toBe('12.345');
  });
  it('explains each error in plain words', () => {
    expect(currencyErrorMessage('too-many-decimals')).toBe('Use at most two digits after the decimal point.');
  });
});
