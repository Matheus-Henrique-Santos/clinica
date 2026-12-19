import { inflateSync } from 'node:zlib';
import { ReportData } from '../report-data';
import { PdfExportService } from './pdf-export.service';

/** Text of each page, as pdfkit writes it: hex strings inside compressed content streams. */
function pagesOf(pdf: Buffer): string[] {
  const pages: string[] = [];
  let from = 0;
  for (;;) {
    const start = pdf.indexOf('stream\n', from);
    if (start < 0) return pages;
    const end = pdf.indexOf('endstream', start);
    from = end + 'endstream'.length;
    const content = inflateSync(
      pdf.subarray(start + 'stream\n'.length, end),
    ).toString('latin1');
    if (!content.includes('TJ')) continue;
    pages.push(
      content
        .split('TJ')
        .map((line) =>
          [...line.matchAll(/<([0-9a-f]+)>/g)]
            .map(([, hex]) => Buffer.from(hex, 'hex').toString('latin1'))
            .join(''),
        )
        .join('\n'),
    );
  }
}

describe('PdfExportService', () => {
  const service = new PdfExportService();

  const appointments = (
    rows: number,
    patient = 'Clara Mendonça',
  ): ReportData<'Data' | 'Paciente' | 'Status' | 'Valor'> => ({
    title: 'Relatório de Agendamentos',
    sheet: 'Agendamentos',
    date: '19/12/2026',
    period: '01/12/2026 a 31/12/2026',
    columns: ['Data', 'Paciente', 'Status', 'Valor'],
    money: ['Valor'],
    data: Array.from({ length: rows }, (_, index) => ({
      Data: '18/12/2026',
      Paciente: `${patient} ${index + 1}`,
      Status: 'Realizado',
      Valor: 1250.5,
    })),
    totals: {},
  });

  it('prints the rows, with amounts in reais', async () => {
    const [page] = pagesOf(await service.generate(appointments(2)));

    for (const text of [
      'Relatório de Agendamentos',
      'Período: 01/12/2026 a 31/12/2026',
      'Clara Mendonça 1',
      'Clara Mendonça 2',
      'Realizado',
      'R$ 1.250,50',
      'Página 1 de 1',
    ]) {
      expect(page).toContain(text);
    }
  });

  it('breaks a long report into full pages, each with the header and its number', async () => {
    const pages = pagesOf(await service.generate(appointments(100)));

    expect(pages.length).toBeGreaterThan(1);
    expect(pages.length).toBeLessThan(5);
    pages.forEach((page, index) => {
      expect(page).toContain('Paciente');
      expect(page).toContain(`Página ${index + 1} de ${pages.length}`);
    });
    const printed = pages.join('\n').match(/Clara Mendonça \d+/g);
    expect(printed).toHaveLength(100);
  });

  it('wraps a long name instead of printing over the next column', async () => {
    const long = 'Maria Aparecida Conceição dos Santos Albuquerque Figueiredo';
    const [page] = pagesOf(await service.generate(appointments(1, long)));

    expect(page).not.toContain(long);
    expect(page.replace(/\s+/g, ' ')).toContain(long);
  });

  it('ends with the totals', async () => {
    const [page] = pagesOf(
      await service.generate({
        ...appointments(1),
        totals: { Data: 'Total', Valor: 98_765.43 },
      }),
    );

    expect(page).toContain('Total');
    expect(page).toContain('R$ 98.765,43');
  });
});
