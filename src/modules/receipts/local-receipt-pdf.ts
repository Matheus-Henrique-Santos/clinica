import PDFDocument from 'pdfkit';
import type { Receipt } from './receipt';

/**
 * Embedded, unlike the fonts every PDF reader has: those only draw Western
 * European letters, and one name like "Michał" would scramble the text around it.
 */
const REGULAR = require.resolve('dejavu-fonts-ttf/ttf/DejaVuSans.ttf');
const BOLD = require.resolve('dejavu-fonts-ttf/ttf/DejaVuSans-Bold.ttf');

const MARGIN = 40;
const SIGNATURE_WIDTH = 230;
const SIGNATURE_HEIGHT = 36;

/** The receipt drawn here, with no other service involved: half an A4 sheet. */
export function localReceiptPdf(receipt: Receipt): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A5',
      layout: 'landscape',
      margin: MARGIN,
      font: REGULAR,
      info: { Title: `Recibo ${receipt.number}` },
    });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const width = doc.page.width - 2 * MARGIN;
    const side = 110;

    doc.font(BOLD).fontSize(13).fillColor('#0f766e');
    doc.text('Recibo', MARGIN + width - side, MARGIN, {
      width: side,
      align: 'right',
    });
    doc.font(REGULAR).fontSize(10).fillColor('#0f172a');
    doc.text(`nº ${receipt.number}`, { width: side, align: 'right' });
    const besideHeading = doc.y;

    doc.font(BOLD).fontSize(16);
    doc.text(receipt.clinic, MARGIN, MARGIN, { width: width - side - 10 });
    doc.font(REGULAR).fontSize(8).fillColor('#475569');
    for (const line of receipt.contact) {
      doc.text(line, { width: width - side - 10 });
    }

    const rule = Math.max(doc.y, besideHeading) + 8;
    doc
      .moveTo(MARGIN, rule)
      .lineTo(MARGIN + width, rule)
      .lineWidth(1)
      .stroke('#0f766e');

    doc.font(BOLD).fontSize(18).fillColor('#0f172a');
    doc.text(receipt.amount, MARGIN, rule + 18, { width });
    doc.font(REGULAR).fontSize(10);
    doc.moveDown(0.5).text(receipt.body, { width, lineGap: 3 });
    doc.fontSize(9).fillColor('#475569');
    doc.moveDown(0.8).text(receipt.issued, { width });

    // At the foot of the page, or on the next one when the text took it all.
    const foot = () => doc.page.height - MARGIN - SIGNATURE_HEIGHT;
    if (doc.y + 24 > foot()) doc.addPage();
    const left = MARGIN + (width - SIGNATURE_WIDTH) / 2;
    const top = foot();
    doc
      .moveTo(left, top)
      .lineTo(left + SIGNATURE_WIDTH, top)
      .lineWidth(0.5)
      .stroke('#0f172a');
    const line = {
      width: SIGNATURE_WIDTH,
      align: 'center',
      height: 12,
      ellipsis: true,
    } as const;
    doc.font(REGULAR).fontSize(10).fillColor('#0f172a');
    doc.text(receipt.professional, left, top + 5, line);
    doc.fontSize(9).fillColor('#475569');
    doc.text(receipt.credentials, left, top + 19, line);

    doc.end();
  });
}
