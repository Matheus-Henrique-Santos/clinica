import * as ExcelJS from 'exceljs';
import { ExcelExportService } from './excel-export.service';

// Exercises exceljs end to end (archiver/zip-stream write path and the
// uuid-backed conditional-format extension) so the dependency overrides in
// package.json cannot silently break report exports.
describe('ExcelExportService', () => {
  const service = new ExcelExportService();

  async function load(buffer: Buffer): Promise<ExcelJS.Workbook> {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
    return workbook;
  }

  it('writes a valid xlsx for the appointments report', async () => {
    const buffer = await service.generateAppointmentsReport({
      title: 'Agendamentos',
      date: '2026-12-12',
      columns: ['Paciente', 'Status'],
      data: [
        { paciente: 'Ana Souza', status: 'CONFIRMED' },
        { paciente: 'João Lima', status: 'CANCELLED' },
      ],
    });

    expect(buffer.subarray(0, 2).toString('latin1')).toBe('PK');
    const sheet = (await load(buffer)).getWorksheet('Agendamentos')!;
    expect(sheet.getRow(1).values).toEqual([undefined, 'Paciente', 'Status']);
    expect(sheet.getRow(3).getCell(1).value).toBe('João Lima');
    expect(sheet.rowCount).toBe(3);
  });

  it('writes the financial report with a styled totals row right after the data', async () => {
    const buffer = await service.generateFinancialReport({
      title: 'Financeiro',
      date: '2026-12-12',
      columns: ['Descricao', 'Valor'],
      data: [
        { descricao: 'Sessão', valor: 150 },
        { descricao: 'Avaliação', valor: 200.5 },
      ],
    });

    const sheet = (await load(buffer)).getWorksheet('Financeiro')!;
    // Header + 2 data rows: the totals row is row 4 and must carry the style
    // (it used to be applied to the empty row 5).
    expect(sheet.rowCount).toBe(4);
    const total = sheet.getRow(4);
    expect(total.getCell(1).value).toBe('TOTAL');
    expect(total.getCell(2).value).toBe(350.5);
    expect(total.font?.bold).toBe(true);
    expect(total.getCell(1).fill).toMatchObject({
      type: 'pattern',
      fgColor: { argb: 'FFC5E0B4' },
    });
  });

  it('round-trips conditional formatting extensions', async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Faixas');
    sheet.addRow([10]);
    sheet.addConditionalFormatting({
      ref: 'A1:A1',
      rules: [
        {
          type: 'dataBar',
          priority: 1,
          cfvo: [{ type: 'min' }, { type: 'max' }],
        },
      ],
    });

    const buffer = (await workbook.xlsx.writeBuffer()) as unknown as Buffer;
    const loaded = await load(buffer);
    expect(loaded.getWorksheet('Faixas')!.getCell('A1').value).toBe(10);
  });
});
