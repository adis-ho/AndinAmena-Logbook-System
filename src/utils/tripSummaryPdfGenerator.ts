import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { format } from 'date-fns';
import { id } from 'date-fns/locale';
import { registerPlusJakartaSans } from './pdfFonts';
import logoAndinPdf from '../assets/images/logo-andin-pdf.png';
import logoAssPdf from '../assets/images/logo-ass-pdf.png';

export interface TripSummaryRow {
  date: string; // formatted e.g. '11 Des 2026'
  unit: string; // e.g. 'Zenix Q (L 1045 AFA)'
  driver: string;
  user: string;
}

const MARGIN_X = 14;
const COLOR_DARK: [number, number, number] = [17, 24, 39]; // #111827
const COLOR_BODY: [number, number, number] = [55, 65, 81]; // #374151
const COLOR_MUTED: [number, number, number] = [107, 114, 128]; // #6B7280
const COLOR_BORDER: [number, number, number] = [229, 231, 235]; // #E5E7EB
const COLOR_ALT_ROW: [number, number, number] = [249, 250, 251]; // #F9FAFB
const COLOR_WHITE: [number, number, number] = [255, 255, 255];

export async function generateTripSummaryPDF(
  rows: TripSummaryRow[],
  filename: string
): Promise<void> {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  await registerPlusJakartaSans(doc);
  doc.setFont('PlusJakartaSans', 'normal');

  const pageWidth = doc.internal.pageSize.getWidth(); // 210mm
  const pageHeight = doc.internal.pageSize.getHeight(); // 297mm

  // Split Logo Header
  // Left logo (341x184 ratio 1.853) -> 20.4mm x 11mm
  try {
    doc.addImage(logoAndinPdf, 'PNG', MARGIN_X, 12, 20.4, 11);
  } catch (err) {
    console.error('Error adding Andin logo to trip summary PDF:', err);
  }

  // Right logo (1005x1024 ratio 0.981) -> 13.7mm x 14mm
  try {
    doc.addImage(logoAssPdf, 'PNG', pageWidth - MARGIN_X - 13.7, 10.5, 13.7, 14);
  } catch (err) {
    console.error('Error adding ASS logo to trip summary PDF:', err);
  }

  // Center header text
  doc.setFont('PlusJakartaSans', 'semibold');
  doc.setFontSize(7.5);
  doc.setTextColor(...COLOR_MUTED);
  doc.text('OPERASIONAL KENDARAAN', pageWidth / 2, 14, { align: 'center' });

  doc.setFont('PlusJakartaSans', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(...COLOR_DARK);
  doc.text('Laporan', pageWidth / 2, 22, { align: 'center' });

  // Header divider line
  doc.setDrawColor(...COLOR_DARK);
  doc.setLineWidth(0.4);
  doc.line(MARGIN_X, 28, pageWidth - MARGIN_X, 28);

  // Minimal print date line
  doc.setFont('PlusJakartaSans', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...COLOR_MUTED);
  doc.text(
    `Tanggal Cetak: ${format(new Date(), 'dd MMM yyyy', { locale: id })}`,
    pageWidth - MARGIN_X,
    34,
    { align: 'right' }
  );

  // 4-column monochrome table (182mm total width)
  const tableBody = rows.map((row) => [
    row.date,
    row.unit,
    row.driver,
    row.user,
  ]);

  autoTable(doc, {
    startY: 39,
    margin: { left: MARGIN_X, right: MARGIN_X, bottom: 18 },
    showHead: 'everyPage',
    theme: 'striped',
    head: [['Tanggal', 'Unit', 'Driver', 'User']],
    body: tableBody,
    styles: {
      font: 'PlusJakartaSans',
      fontSize: 8.5,
      textColor: COLOR_BODY,
      cellPadding: { top: 3, right: 3.5, bottom: 3, left: 3.5 },
      lineColor: COLOR_BORDER,
      lineWidth: { bottom: 0.2 },
    },
    headStyles: {
      font: 'PlusJakartaSans',
      fontStyle: 'bold',
      fontSize: 8,
      fillColor: COLOR_DARK,
      textColor: COLOR_WHITE,
      cellPadding: { top: 3, right: 3.5, bottom: 3, left: 3.5 },
      lineWidth: 0,
    },
    bodyStyles: {
      fillColor: COLOR_WHITE,
    },
    alternateRowStyles: {
      fillColor: COLOR_ALT_ROW,
    },
    columnStyles: {
      0: { cellWidth: 33, fontStyle: 'bold', textColor: COLOR_DARK },
      1: { cellWidth: 62, textColor: COLOR_DARK },
      2: { cellWidth: 43 },
      3: { cellWidth: 44 },
    },
  });

  // Summary Bar below table
  const lastAutoTable = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable;
  let summaryY = lastAutoTable ? lastAutoTable.finalY : 39;
  const barHeight = 9;

  if (summaryY + barHeight > pageHeight - 18) {
    doc.addPage();
    summaryY = 20;
  }

  const barWidth = pageWidth - MARGIN_X * 2;
  doc.setFillColor(...COLOR_ALT_ROW);
  doc.rect(MARGIN_X, summaryY, barWidth, barHeight, 'F');

  // Top dark rule + bottom hairline border
  doc.setDrawColor(...COLOR_DARK);
  doc.setLineWidth(0.45);
  doc.line(MARGIN_X, summaryY, pageWidth - MARGIN_X, summaryY);

  doc.setDrawColor(...COLOR_BORDER);
  doc.setLineWidth(0.2);
  doc.line(MARGIN_X, summaryY + barHeight, pageWidth - MARGIN_X, summaryY + barHeight);

  // Summary labels
  doc.setFont('PlusJakartaSans', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...COLOR_BODY);
  doc.text('TOTAL PERJALANAN', MARGIN_X + 3.5, summaryY + 5.7);

  doc.setFont('PlusJakartaSans', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...COLOR_DARK);
  doc.text(`${rows.length} Trip`, pageWidth - MARGIN_X - 3.5, summaryY + 5.8, { align: 'right' });

  // Minimal footer on every page
  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setDrawColor(...COLOR_BORDER);
    doc.setLineWidth(0.25);
    doc.line(MARGIN_X, pageHeight - 13, pageWidth - MARGIN_X, pageHeight - 13);

    doc.setFont('PlusJakartaSans', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...COLOR_MUTED);
    doc.text(
      `Halaman ${i} dari ${pageCount}`,
      pageWidth - MARGIN_X,
      pageHeight - 8,
      { align: 'right' }
    );
  }

  doc.save(filename);
}
