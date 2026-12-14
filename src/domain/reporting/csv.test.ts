import { describe, expect, it } from 'vitest';
import { csvField, plainRupees, rupeesNumber, toCsv } from './csv';

describe('CSV export', () => {
  it('quotes commas, quotes and line breaks', () => {
    expect(csvField('Example Kitchen, Pune')).toBe('"Example Kitchen, Pune"');
    expect(csvField('He said "hi"')).toBe('"He said ""hi"""');
    expect(csvField('two\nlines')).toBe('"two\nlines"');
    expect(csvField(null)).toBe('');
    expect(csvField(12.5)).toBe('12.5');
  });

  it('neutralises text a spreadsheet would run as a formula', () => {
    expect(csvField('=HYPERLINK("http://x")')).toBe(`"'=HYPERLINK(""http://x"")"`);
    expect(csvField('+91 98765')).toBe("'+91 98765");
    expect(csvField('-5')).toBe("'-5");
    expect(csvField('@sum')).toBe("'@sum");
  });

  it('writes a BOM and CRLF rows', () => {
    expect(
      toCsv([
        ['Date', 'Amount'],
        ['2026-12-01', '150.00'],
      ]),
    ).toBe('\uFEFFDate,Amount\r\n2026-12-01,150.00\r\n');
  });

  it('formats paise exactly', () => {
    expect(plainRupees(123_456)).toBe('1234.56');
    expect(plainRupees(5)).toBe('0.05');
    expect(plainRupees(-100)).toBe('-1.00');
    expect(rupeesNumber(999_999_999_999_9)).toBe(99_999_999_999.99);
  });
});
