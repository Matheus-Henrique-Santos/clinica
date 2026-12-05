import type { AxiosResponse } from 'axios';

/** Largest page the API serves (`?limit=` 1–100). */
export const MAX_PAGE_SIZE = 100;

export interface Page<T> {
  items: T[];
  total: number;
}

/** Reads a paged list response: the array body plus `X-Total-Count`. */
export function toPage<T>(response: AxiosResponse<T[]>): Page<T> {
  const header = Number(response.headers['x-total-count']);
  return {
    items: response.data,
    total: Number.isFinite(header) ? header : response.data.length,
  };
}

/**
 * Loads every page of a list, for screens that need the whole set as a
 * lookup (names on the agenda, pickers). Stops on a short or empty page so a
 * list that shrinks meanwhile cannot loop forever.
 */
export async function fetchAllPages<T>(
  fetchPage: (offset: number, limit: number) => Promise<Page<T>>,
): Promise<T[]> {
  const all: T[] = [];
  for (;;) {
    const { items, total } = await fetchPage(all.length, MAX_PAGE_SIZE);
    all.push(...items);
    if (items.length < MAX_PAGE_SIZE || all.length >= total) return all;
  }
}
