import { percentToBps } from './percent';

describe('percentToBps', () => {
  it('reads whole and decimal percentages exactly', () => {
    expect(percentToBps('15')).toBe(1500);
    expect(percentToBps('15.5')).toBe(1550);
    expect(percentToBps('0')).toBe(0);
    expect(percentToBps('13.99')).toBe(1399);
    expect(percentToBps('1.234')).toBeNull();
    expect(percentToBps('abc')).toBeNull();
  });
});
