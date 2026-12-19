import { Injectable } from '@nestjs/common';
import * as ExcelJS from 'exceljs';
import { ReportData } from '../report-data';

const HEADER_FILL = 'FF0F766E';
const TOTALS_FILL = 'FFCCFBF1';

@Injectable()
export class ExcelExportService {
  async generate<Column extends string>(
    report: ReportData<Column>,
  ): Promise<Buffer> {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet(report.sheet, {
      views: [{ state: 'frozen', ySplit: 1 }],
    });

    sheet.columns = report.columns.map((column) => ({
      header: column,
      key: column,
      width: 24,
      // Amounts stay numbers, so that they can be summed and filtered.
      style: report.money.includes(column)
        ? { numFmt: '"R$" #,##0.00' }
        : undefined,
    }));
    this.highlight(sheet.getRow(1), HEADER_FILL, 'FFFFFFFF');

    sheet.addRows(report.data);

    if (Object.keys(report.totals).length > 0) {
      this.highlight(sheet.addRow(report.totals), TOTALS_FILL);
    }

    return (await workbook.xlsx.writeBuffer()) as unknown as Buffer;
  }

  private highlight(row: ExcelJS.Row, background: string, text?: string) {
    row.font = { bold: true, ...(text && { color: { argb: text } }) };
    row.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: background },
    };
  }
}
