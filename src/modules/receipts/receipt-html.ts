import type { Receipt } from './receipt';

const ENTITIES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/g, (character) => ENTITIES[character]);

/** Self-contained page: the PDF service renders without scripts and without network. */
export function receiptHtml(receipt: Receipt): string {
  const text = (value: string) => escapeHtml(value);
  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<title>Recibo ${text(receipt.number)}</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; color: #0f172a; font: 11pt/1.5 Helvetica, Arial, sans-serif; }
  header { display: flex; justify-content: space-between; gap: 12mm; border-bottom: 1px solid #0f766e; padding-bottom: 4mm; }
  h1 { margin: 0; font-size: 16pt; overflow-wrap: anywhere; }
  .contact, .issued { color: #475569; font-size: 9pt; }
  .number { text-align: right; white-space: nowrap; }
  .number strong { display: block; color: #0f766e; font-size: 13pt; }
  .amount { margin: 8mm 0 4mm; font-size: 18pt; font-weight: bold; }
  .body { overflow-wrap: anywhere; }
  .signature { margin: 18mm auto 0; width: 80mm; border-top: 1px solid #0f172a; padding-top: 2mm; text-align: center; break-inside: avoid; }
  .signature span { display: block; color: #475569; font-size: 9pt; }
</style>
</head>
<body>
<header>
  <div>
    <h1>${text(receipt.clinic)}</h1>
    ${receipt.contact.map((line) => `<div class="contact">${text(line)}</div>`).join('\n    ')}
  </div>
  <div class="number"><strong>Recibo</strong>nº ${text(receipt.number)}</div>
</header>
<p class="amount">${text(receipt.amount)}</p>
<p class="body">${text(receipt.body)}</p>
<p class="issued">${text(receipt.issued)}</p>
<div class="signature">${text(receipt.professional)}<span>${text(receipt.credentials)}</span></div>
</body>
</html>
`;
}
