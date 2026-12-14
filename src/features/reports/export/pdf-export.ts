import regularUrl from '@/assets/pdf-fonts/WixMadeforText_400Regular.ttf?url';
import semiboldUrl from '@/assets/pdf-fonts/WixMadeforText_600SemiBold.ttf?url';
import { formatINR } from '@/domain/money/money';
import type { MonthReport } from '@/services/report-service';
import { formatDate } from '@/utils/dates';
import { reportTables, reportTitle } from './rows';

async function base64Of(url: string): Promise<string> {
  const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000)
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

/**
 * The monthly report as a PDF, built on the phone with jsPDF. It embeds Wix Madefor Text (SIL OFL)
 * so ₹ and Indian digit grouping print correctly.
 */
export async function monthReportPdf(report: MonthReport, generatedOn: string): Promise<Uint8Array> {
  const [{ jsPDF }, { autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  doc.addFileToVFS('WixMadeforText-Regular.ttf', await base64Of(regularUrl));
  doc.addFont('WixMadeforText-Regular.ttf', 'Madefor', 'normal');
  doc.addFileToVFS('WixMadeforText-SemiBold.ttf', await base64Of(semiboldUrl));
  doc.addFont('WixMadeforText-SemiBold.ttf', 'Madefor', 'bold');
  doc.setFont('Madefor', 'bold');
  doc.setFontSize(18);
  doc.text(reportTitle(report), 40, 56);
  doc.setFont('Madefor', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(90);
  doc.text(
    `Figures up to ${formatDate(report.asOf)}. Made on ${formatDate(generatedOn)} on this phone.`,
    40,
    74,
  );

  let y = 96;
  for (const table of reportTables(report)) {
    if (table.rows.length === 0) continue;
    autoTable(doc, {
      startY: y,
      head: [
        [
          {
            content: table.title,
            colSpan: table.columns.length,
            styles: { fontStyle: 'bold', fontSize: 12, textColor: 20, fillColor: false },
          },
        ],
        table.columns,
      ],
      body: table.rows.map((row) =>
        row.map((cell) => (typeof cell === 'number' ? formatINR(cell) : (cell ?? ''))),
      ),
      styles: {
        font: 'Madefor',
        fontSize: 9.5,
        cellPadding: 4,
        textColor: 30,
        lineColor: 220,
        lineWidth: { bottom: 0.5 },
      },
      headStyles: { font: 'Madefor', fontStyle: 'bold', fillColor: false, textColor: 60 },
      columnStyles: Object.fromEntries(
        table.columns.map((_, i) => [i, { halign: i === 0 ? 'left' : 'right' }]),
      ),
      margin: { left: 40, right: 40 },
      theme: 'plain',
    });
    const last = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable;
    y = (last?.finalY ?? y) + 18;
  }
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i += 1) {
    doc.setPage(i);
    doc.setFontSize(8.5);
    doc.setTextColor(120);
    doc.text(
      `Page ${String(i)} of ${String(pages)}. Not encrypted: keep this file private.`,
      40,
      doc.internal.pageSize.getHeight() - 24,
    );
  }
  return new Uint8Array(doc.output('arraybuffer'));
}
