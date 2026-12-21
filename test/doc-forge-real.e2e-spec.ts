import { resetAppConfig } from '../src/config';
import { DocForgeClient } from '../src/modules/receipts/doc-forge.client';
import { receiptHtml } from '../src/modules/receipts/receipt-html';

const FORGE_URL = process.env.DOC_FORGE_REAL_URL;
const FORGE_KEY = process.env.DOC_FORGE_REAL_KEY ?? 'df_dev_matheus_123';

/**
 * The receipt against the real doc-forge (built from its source and started by
 * CI). Skipped when DOC_FORGE_REAL_URL is not set, so a plain `npm run
 * test:e2e` does not need it.
 */
(FORGE_URL ? describe : describe.skip)('PDF service, real (e2e)', () => {
  const env = { ...process.env };
  const useKey = (key: string) => {
    process.env.PDF_DRIVER = 'doc-forge';
    process.env.DOC_FORGE_URL = FORGE_URL;
    process.env.DOC_FORGE_KEY = key;
    process.env.DOC_FORGE_TIMEOUT_MS = '30000';
    resetAppConfig();
  };

  afterAll(() => {
    process.env = { ...env };
    resetAppConfig();
  });

  const html = receiptHtml({
    number: 'AB12CD34',
    clinic: 'Clínica Recibo',
    contact: ['Rua das Flores, 10', '(11) 4002-8922'],
    amount: 'R$ 120,50',
    body: 'Recebemos de Carla Dias, a importância de R$ 120,50 (cento e vinte reais e cinquenta centavos).',
    professional: 'Rafael Souza',
    credentials: 'Pilates',
    issued: 'Emitido em 09/03/2027',
    filename: 'recibo.pdf',
  });

  it('turns the receipt into a one-page A5 PDF', async () => {
    useKey(FORGE_KEY);
    const pdf = await new DocForgeClient().render(html, 'recibo.pdf');
    const raw = pdf.toString('latin1');

    expect(raw).toMatch(/^%PDF-/);
    expect(raw.match(/\/Type\s*\/Page\b/g)).toHaveLength(1);
    // 210 × 148 mm, in points.
    const [, width, height] =
      /\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)/.exec(raw) ?? [];
    expect(Math.round(Number(width) / 10)).toBe(60);
    expect(Math.round(Number(height) / 10)).toBe(42);
  });

  it('reports a refused key by its code', async () => {
    useKey('df_chave_errada');
    await expect(
      new DocForgeClient().render(html, 'recibo.pdf'),
    ).rejects.toThrow('HTTP 401 unauthorized');
  });
});
