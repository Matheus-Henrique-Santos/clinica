export type ReportCell = string | number;

/**
 * A report ready to be exported. The rows are typed by the column names, so a row that does not
 * match the columns (which would come out blank in the file) does not compile.
 */
export interface ReportData<Column extends string = string> {
  title: string;
  /** Name of the Excel sheet. */
  sheet: string;
  /** Day the report was issued. */
  date: string;
  /** "01/12/2026 a 31/12/2026" */
  period: string;
  columns: readonly Column[];
  /** Columns shown as Brazilian currency. */
  money: readonly Column[];
  data: Record<Column, ReportCell>[];
  /** Last row, in bold. Columns left out stay empty. */
  totals: Partial<Record<Column, ReportCell>>;
}

const BRL = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

/** Text of a cell as a person reads it. */
export function formatCell(value: ReportCell, isMoney: boolean): string {
  if (typeof value === 'string') return value;
  return isMoney
    ? BRL.format(value).replace(/\u00a0/g, ' ')
    : value.toLocaleString('pt-BR');
}

/** Sum in cents, so that 0.1 + 0.2 is 0.3. */
export function sumMoney(values: (number | null)[]): number {
  return (
    values.reduce<number>(
      (cents, value) => cents + Math.round((value ?? 0) * 100),
      0,
    ) / 100
  );
}
