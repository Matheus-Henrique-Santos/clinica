const UNITS = [
  '',
  'um',
  'dois',
  'três',
  'quatro',
  'cinco',
  'seis',
  'sete',
  'oito',
  'nove',
  'dez',
  'onze',
  'doze',
  'treze',
  'quatorze',
  'quinze',
  'dezesseis',
  'dezessete',
  'dezoito',
  'dezenove',
];
const TENS = [
  '',
  '',
  'vinte',
  'trinta',
  'quarenta',
  'cinquenta',
  'sessenta',
  'setenta',
  'oitenta',
  'noventa',
];
const HUNDREDS = [
  '',
  'cento',
  'duzentos',
  'trezentos',
  'quatrocentos',
  'quinhentos',
  'seiscentos',
  'setecentos',
  'oitocentos',
  'novecentos',
];

function group(value: number): string {
  if (value === 100) return 'cem';
  const rest = value % 100;
  const parts = [HUNDREDS[Math.floor(value / 100)]];
  if (rest < 20) parts.push(UNITS[rest]);
  else parts.push(TENS[Math.floor(rest / 10)], UNITS[rest % 10]);
  return parts.filter(Boolean).join(' e ');
}

function whole(value: number): string {
  const millions = Math.floor(value / 1_000_000);
  const thousands = Math.floor(value / 1000) % 1000;
  const rest = value % 1000;
  const parts: string[] = [];
  if (millions > 0) {
    parts.push(`${group(millions)} ${millions === 1 ? 'milhão' : 'milhões'}`);
  }
  if (thousands > 0) {
    parts.push(thousands === 1 ? 'mil' : `${group(thousands)} mil`);
  }
  if (rest > 0) parts.push(group(rest));

  const last = parts.pop() ?? 'zero';
  if (parts.length === 0) return last;
  // "mil e cem", "mil e vinte", but "mil, cento e vinte".
  const tail = rest > 0 ? rest : thousands;
  const link = tail < 100 || tail % 100 === 0 ? ' e ' : ', ';
  return `${parts.join(', ')}${link}${last}`;
}

/** "mil, duzentos e trinta e quatro reais e cinquenta e seis centavos" */
export function amountInWords(amount: number): string {
  const cents = Math.round(amount * 100);
  const reais = Math.floor(cents / 100);
  const rest = cents % 100;
  const parts: string[] = [];
  if (reais > 0 || rest === 0) {
    // "um milhão de reais", but "um milhão e um reais".
    const of = reais >= 1_000_000 && reais % 1_000_000 === 0 ? 'de ' : '';
    parts.push(`${whole(reais)} ${of}${reais === 1 ? 'real' : 'reais'}`);
  }
  if (rest > 0) {
    parts.push(`${whole(rest)} ${rest === 1 ? 'centavo' : 'centavos'}`);
  }
  return parts.join(' e ');
}
