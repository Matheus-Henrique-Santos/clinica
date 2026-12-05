import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';

export const DEFAULT_PAGE_SIZE = 50;
export const MAX_PAGE_SIZE = 100;

/** Header carrying the size of the whole list behind a paged response. */
export const TOTAL_COUNT_HEADER = 'X-Total-Count';

/**
 * `?limit=&offset=` for list endpoints. The body stays a plain array and the
 * total travels in {@link TOTAL_COUNT_HEADER}, so clients that only read the
 * array keep working.
 */
export class PageQuery {
  /** Items per page (1–100, default 50). */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_PAGE_SIZE)
  limit?: number;

  /** Items to skip (default 0). */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset?: number;
}

export interface Page<T> {
  items: T[];
  total: number;
}

export function pageOptions(query: PageQuery = {}): {
  take: number;
  skip: number;
} {
  return {
    take: query.limit ?? DEFAULT_PAGE_SIZE,
    skip: query.offset ?? 0,
  };
}

/** Escapes LIKE wildcards so user text is matched literally. */
export function likePattern(text: string): string {
  return `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}
