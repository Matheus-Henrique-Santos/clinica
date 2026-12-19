import { Transform } from 'class-transformer';

/** Cuts the spaces around a text before validating, so "   " counts as empty. */
export const Trim = () =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  );
