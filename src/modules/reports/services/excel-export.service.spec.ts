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

  it('writes each value under its column, with amounts as numbers', async () => {
    const buffer = await service.generate({
      title: 'Relatório de Agendamentos',
      sheet: 'Agendamentos',
      date: '12/12/2026',
      period: '01/12/2026 a 31/12/2026',
      columns: ['Paciente', 'Duração (min)', 'Valor'],
      money: ['Valor'],
      data: [
        { Paciente: 'Ana Souza', 'Duração (min)': 50, Valor: 150 },
        { Paciente: '=1+1', 'Duração (min)': 30, Valor: 0 },
      ],
      totals: {},
    });

    expect(buffer.subarray(0, 2).toString('latin1')).toBe('PK');
    const sheet = (await load(buffer)).getWorksheet('Agendamentos')!;
    expect(sheet.getRow(1).values).toEqual([
      undefined,
      'Paciente',
      'Duração (min)',
      'Valor',
    ]);
    expect(sheet.getRow(2).values).toEqual([undefined, 'Ana Souza', 50, 150]);
    expect(sheet.getCell('C2').numFmt).toBe('"R$" #,##0.00');
    // Typed text, never a formula.
    expect(sheet.getCell('A3').type).toBe(ExcelJS.ValueType.String);
    expect(sheet.rowCount).toBe(3);
  });

  it('ends with the totals under their own columns', async () => {
    const buffer = await service.generate({
      title: 'Relatório por Profissional',
      sheet: 'Profissionais',
      date: '12/12/2026',
      period: '01/12/2026 a 31/12/2026',
      columns: ['Profissional', 'Registro', 'Faturamento'],
      money: ['Faturamento'],
      data: [{ Profissional: 'Lia', Registro: 'A-1', Faturamento: 350.5 }],
      totals: { Profissional: 'Total', Faturamento: 350.5 },
    });

    const sheet = (await load(buffer)).getWorksheet('Profissionais')!;
    expect(sheet.rowCount).toBe(3);
    const total = sheet.getRow(3);
    expect(total.getCell(1).value).toBe('Total');
    expect(total.getCell(2).value).toBeNull();
    expect(total.getCell(3).value).toBe(350.5);
    expect(total.font?.bold).toBe(true);
    expect(total.getCell(1).fill).toMatchObject({ type: 'pattern' });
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
