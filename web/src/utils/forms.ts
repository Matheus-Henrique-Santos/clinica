/** Optional fields left blank stay out of the request: the API checks the format of what it gets. */
export function withoutBlanks<T extends Record<string, unknown>>(values: T): T {
  return Object.fromEntries(
    Object.entries(values).filter(([, value]) => !(typeof value === 'string' && value.trim() === '')),
  ) as T;
}

const MONEY = /^(\d{1,3}(\.\d{3})+|\d+)(,\d{1,2})?$|^\d+\.\d{1,2}$/;

/** "1.250,50", "1250,5" or "1250.50" as a number; null when blank, NaN when it is not an amount. */
export function parseMoney(text: string): number | null {
  const typed = text.replace(/^\s*R\$/, '').trim();
  if (typed === '') return null;
  if (!MONEY.test(typed)) return NaN;
  return Number(/^\d+\.\d{1,2}$/.test(typed) ? typed : typed.replace(/\./g, '').replace(',', '.'));
}

/** Amount as typed in a form field: 1250.5 → "1.250,50". */
export function moneyText(value: number | null | undefined): string {
  return value == null ? '' : value.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
