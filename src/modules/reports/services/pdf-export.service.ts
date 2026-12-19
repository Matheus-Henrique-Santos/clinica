import { Injectable } from '@nestjs/common';
import PDFDocument from 'pdfkit';
import { formatCell, ReportCell, ReportData } from '../report-data';

const MARGIN = 40;
const PADDING = 4;
/** Room kept at the bottom of each page for its number. */
const FOOTER = 24;
const FONT_SIZE = 9;

interface Cell {
  text: string;
  align: 'left' | 'right';
}

@Injectable()
export class PdfExportService {
  async generate<Column extends string>(
    report: ReportData<Column>,
  ): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({
        size: 'A4',
        layout: report.columns.length > 5 ? 'landscape' : 'portrait',
        margin: MARGIN,
        // Pages are numbered at the end, when the total is known.
        bufferPages: true,
        info: { Title: report.title },
      });
      const buffers: Buffer[] = [];
      doc.on('data', (chunk: Buffer) => buffers.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(buffers)));
      doc.on('error', reject);

      this.addHeading(doc, report);
      this.addTable(doc, report);
      this.addPageNumbers(doc, report.date);

      doc.end();
    });
  }

  private addHeading(
    doc: PDFKit.PDFDocument,
    report: Pick<ReportData, 'title' | 'period'>,
  ) {
    doc.font('Helvetica').fontSize(10).fillColor('#0f766e');
    doc.text('controlador_agendas');
    doc.font('Helvetica-Bold').fontSize(16).fillColor('#0f172a');
    doc.text(report.title);
    doc.font('Helvetica').fontSize(10).fillColor('#475569');
    doc.text(`Período: ${report.period}`);
    doc.fillColor('#0f172a').moveDown();
  }

  private addTable<Column extends string>(
    doc: PDFKit.PDFDocument,
    report: ReportData<Column>,
  ) {
    const isNumeric = (column: Column) =>
      report.data.some((row) => typeof row[column] === 'number');
    const cells = (
      valueOf: (column: Column) => ReportCell | undefined,
    ): Cell[] =>
      report.columns.map((column) => ({
        text: formatCell(valueOf(column) ?? '', report.money.includes(column)),
        align: isNumeric(column) ? 'right' : 'left',
      }));

    const header = cells((column) => column);
    this.addRow(doc, header, { bold: true, background: '#ccfbf1' });

    for (const row of report.data) {
      this.addRow(
        doc,
        cells((column) => row[column]),
        { header },
      );
    }
    if (Object.keys(report.totals).length > 0) {
      this.addRow(
        doc,
        cells((column) => report.totals[column]),
        {
          header,
          bold: true,
          background: '#f1f5f9',
        },
      );
    }
  }

  /** Long names wrap; a row that does not fit goes to the next page, under a new header. */
  private addRow(
    doc: PDFKit.PDFDocument,
    cells: Cell[],
    options: { header?: Cell[]; bold?: boolean; background?: string },
  ) {
    const font = options.bold ? 'Helvetica-Bold' : 'Helvetica';
    const tableWidth = doc.page.width - 2 * MARGIN;
    const columnWidth = tableWidth / cells.length;
    const textWidth = columnWidth - 2 * PADDING;

    doc.font(font).fontSize(FONT_SIZE);
    const height =
      Math.max(
        ...cells.map(({ text }) =>
          doc.heightOfString(text || ' ', { width: textWidth }),
        ),
      ) +
      2 * PADDING;

    if (doc.y + height > doc.page.height - MARGIN - FOOTER && options.header) {
      doc.addPage();
      this.addRow(doc, options.header, { bold: true, background: '#ccfbf1' });
      doc.font(font).fontSize(FONT_SIZE);
    }

    const top = doc.y;
    if (options.background) {
      doc
        .rect(MARGIN, top, tableWidth, height)
        .fill(options.background)
        .fillColor('#0f172a');
    }
    cells.forEach(({ text, align }, index) => {
      doc.text(text, MARGIN + index * columnWidth + PADDING, top + PADDING, {
        width: textWidth,
        align,
      });
    });
    doc
      .moveTo(MARGIN, top + height)
      .lineTo(MARGIN + tableWidth, top + height)
      .lineWidth(0.5)
      .stroke('#cbd5e1');
    doc.x = MARGIN;
    doc.y = top + height;
  }

  private addPageNumbers(doc: PDFKit.PDFDocument, date: string) {
    const { start, count } = doc.bufferedPageRange();
    for (let page = start; page < start + count; page++) {
      doc.switchToPage(page);
      doc.font('Helvetica').fontSize(8).fillColor('#475569');
      doc.text(
        `Emitido em ${date} · Página ${page - start + 1} de ${count}`,
        MARGIN,
        doc.page.height - MARGIN - 10,
        {
          width: doc.page.width - 2 * MARGIN,
          align: 'right',
          lineBreak: false,
        },
      );
    }
  }
}
