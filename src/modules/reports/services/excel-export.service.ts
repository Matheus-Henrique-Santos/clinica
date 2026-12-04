import { Injectable } from '@nestjs/common';
import * as ExcelJS from 'exceljs';

export type ReportRow = Record<string, unknown>;

export interface ReportData {
  title: string;
  date: string;
  columns: string[];
  data: ReportRow[];
}

@Injectable()
export class ExcelExportService {
  async generateAppointmentsReport(reportData: ReportData): Promise<Buffer> {
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet('Agendamentos');

    worksheet.columns = reportData.columns.map((col) => ({
      header: col,
      key: col.toLowerCase().replace(/\s+/g, '_'),
      width: 20,
    }));

    worksheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    worksheet.getRow(1).fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF0070C0' },
    };

    reportData.data.forEach((row) => {
      worksheet.addRow(row);
    });

    return (await workbook.xlsx.writeBuffer()) as unknown as Buffer;
  }

  async generateFinancialReport(reportData: ReportData): Promise<Buffer> {
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet('Financeiro');

    worksheet.columns = reportData.columns.map((col) => ({
      header: col,
      key: col.toLowerCase().replace(/\s+/g, '_'),
      width: 25,
    }));

    worksheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    worksheet.getRow(1).fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF00B050' },
    };

    reportData.data.forEach((row) => {
      worksheet.addRow(row);
    });

    const totals = this.calculateTotals(reportData.data);
    const totalRowNumber = reportData.data.length + 3;
    worksheet.addRow(['TOTAL', ...Object.values(totals)]);

    const totalRowObj = worksheet.getRow(totalRowNumber);
    totalRowObj.font = { bold: true };
    totalRowObj.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFC5E0B4' },
    };

    return (await workbook.xlsx.writeBuffer()) as unknown as Buffer;
  }

  private calculateTotals(data: ReportRow[]): Record<string, number> {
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
