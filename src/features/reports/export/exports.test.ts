import regularInline from '@/assets/pdf-fonts/WixMadeforText_400Regular.ttf?inline';
import semiboldInline from '@/assets/pdf-fonts/WixMadeforText_600SemiBold.ttf?inline';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ReportService } from '@/services/report-service';
import { createFinance } from '@/test-utils/finance';
import { transactionsCsv } from './csv-export';
import { monthReportPdf } from './pdf-export';
import { monthReportXlsx } from './xlsx-export';

async function setup() {
  const f = await createFinance();
  await f.transactions.create({
    type: 'income',
    date: '2026-12-01',
    amount: 5_000_000,
    accountId: f.ids.icici,
    categoryId: f.ids.income,
    paymentMethodId: f.ids.bankTransfer,
    description: 'Salary',
  });
  await f.transactions.create({
    type: 'expense',
    date: '2026-12-03',
    amount: 123_456,
    accountId: f.ids.sbi,
    categoryId: f.ids.food,
    paymentMethodId: f.ids.gpay,
    merchant: '=cmd|calc, "Kitchen"',
  });
  const reports = new ReportService(f.db, f.platform.files);
  return { f, reports };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('exports', () => {
  it('CSV lists every transaction oldest first, quoted and formula-safe', async () => {
    const { reports } = await setup();
    const text = new TextDecoder().decode(
      transactionsCsv(await reports.transactionsFor('2026-12-01', '2026-12-31')),
    );
    const lines = text.replace('\uFEFF', '').trim().split('\r\n');
    expect(lines[0]).toBe(
      'Date,Type,Title,Category,Account,To account,Payment method,Amount (₹),Description,Merchant,Notes',
    );
    expect(lines[1]).toBe('2026-12-01,Income,Salary,Income,Example ICICI,,Bank transfer,50000.00,Salary,,');
    expect(lines[2]).toContain('1234.56');
    expect(lines[2]).toContain(`"'=cmd|calc, ""Kitchen"""`);
  });

  it('Excel workbook is a real .xlsx file', async () => {
    const { reports } = await setup();
    const report = await reports.monthReport('2026-12', '2026-12-14');
    const bytes = await monthReportXlsx(report, await reports.transactionsFor('2026-12-01', '2026-12-14'));
    expect(String.fromCharCode(bytes[0] ?? 0, bytes[1] ?? 0)).toBe('PK');
    expect(bytes.length).toBeGreaterThan(2000);
  });

  it('PDF embeds the font with the rupee sign', async () => {
    const { reports } = await setup();
    // The fonts as the app ships them, served from memory instead of the app's asset URLs.
    vi.stubGlobal('fetch', (url: string) => {
      const inline = url.includes('SemiBold') ? semiboldInline : regularInline;
      const bytes = Uint8Array.from(atob(inline.split(',')[1] ?? ''), (c) => c.charCodeAt(0));
      return Promise.resolve(new Response(bytes));
    });
    const report = await reports.monthReport('2026-12', '2026-12-14');
    const bytes = await monthReportPdf(report, '2026-12-14');
    const head = new TextDecoder('latin1').decode(bytes.subarray(0, 8));
    expect(head.startsWith('%PDF-')).toBe(true);
    const text = new TextDecoder('latin1').decode(bytes);
    expect(text).toContain('/BaseFont /Madefor');
    expect(text).toContain('/FontFile2'); // the TrueType font is embedded, so ₹ prints anywhere
    // The text map includes U+20B9 (₹): amounts were written with the rupee sign, not a stand-in.
    expect(text).toMatch(/<20[bB]9>/);
  });
});
