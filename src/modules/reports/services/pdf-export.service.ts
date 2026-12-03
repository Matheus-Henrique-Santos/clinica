import { Injectable } from '@nestjs/common';
import PDFDocument from 'pdfkit';

export interface ReportData {
  title: string;
  date: string;
  columns: string[];
  data: any[];
}

@Injectable()
export class PdfExportService {
  async generateAppointmentsReport(reportData: ReportData): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument();
      const buffers: Buffer[] = [];

      doc.on('data', (chunk) => buffers.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(buffers)));
      doc.on('error', reject);

      this.addHeader(doc, reportData.title, reportData.date);
      this.addTable(doc, reportData.columns, reportData.data);

      doc.end();
    });
  }

  async generateFinancialReport(reportData: ReportData): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument();
      const buffers: Buffer[] = [];

      doc.on('data', (chunk) => buffers.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(buffers)));
      doc.on('error', reject);

      this.addHeader(doc, reportData.title, reportData.date);
      this.addTable(doc, reportData.columns, reportData.data);

      const totals = this.calculateTotals(reportData.data);
      this.addTotals(doc, totals);

      doc.end();
    });
  }

  private addHeader(doc: PDFDocument, title: string, date: string) {
    doc.fontSize(20).text('ZenFisio', { align: 'center' });
    doc.fontSize(16).text(title, { align: 'center' });
    doc.fontSize(10).text(`Data: ${date}`, { align: 'center' });
    doc.moveDown();
  }

  private addTable(doc: PDFDocument, columns: string[], data: any[]) {
    const tableTop = doc.y;
    const columnWidth = 550 / columns.length;
    const rowHeight = 20;

    doc.fontSize(9);

    columns.forEach((col, i) => {
      doc.text(col, 50 + i * columnWidth, tableTop, {
        width: columnWidth - 5,
        align: 'left',
        bold: true,
      });
    });

    doc.moveTo(50, tableTop + 20).lineTo(600, tableTop + 20).stroke();

    let y = tableTop + 25;
    data.forEach((row) => {
      columns.forEach((col, i) => {
        const value = row[col.toLowerCase().replace(/\s+/g, '_')] || '';
        doc.text(String(value), 50 + i * columnWidth, y, {
          width: columnWidth - 5,
          align: 'left',
        });
      });
      y += rowHeight;
      doc.moveTo(50, y).lineTo(600, y).stroke();
    });
  }

  private addTotals(doc: PDFDocument, totals: Record<string, number>) {
    doc.moveDown();
    doc.fontSize(10).font('Helvetica-Bold');

    Object.entries(totals).forEach(([key, value]) => {
      doc.text(`${key}: ${value.toFixed(2)}`);
    });
  }

  private calculateTotals(data: any[]): Record<string, number> {
    const totals: Record<string, number> = {};

    data.forEach((row) => {
      Object.entries(row).forEach(([key, value]) => {
        if (typeof value === 'number') {
          totals[key] = (totals[key] || 0) + value;
        }
      });
    });

    return totals;
  }
}
