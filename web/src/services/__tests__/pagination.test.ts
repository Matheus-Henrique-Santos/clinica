import { describe, expect, it, vi } from 'vitest';
import type { AxiosResponse } from 'axios';
import { fetchAllPages, MAX_PAGE_SIZE, toPage } from '../pagination';

describe('toPage', () => {
  it('reads the total from X-Total-Count', () => {
    const page = toPage({ data: [1, 2], headers: { 'x-total-count': '120' } } as unknown as AxiosResponse<number[]>);
    expect(page).toEqual({ items: [1, 2], total: 120 });
  });

  it('falls back to the body length without the header', () => {
    const page = toPage({ data: [1, 2], headers: {} } as unknown as AxiosResponse<number[]>);
    expect(page.total).toBe(2);
  });
});

describe('fetchAllPages', () => {
  it('walks every page with the largest page size', async () => {
    const rows = Array.from({ length: 230 }, (_, i) => i);
    const fetchPage = vi.fn(async (offset: number, limit: number) => ({
      items: rows.slice(offset, offset + limit),
      total: rows.length,
    }));

    expect(await fetchAllPages(fetchPage)).toEqual(rows);
    expect(fetchPage.mock.calls).toEqual([
      [0, MAX_PAGE_SIZE],
      [100, MAX_PAGE_SIZE],
      [200, MAX_PAGE_SIZE],
    ]);
  });

  it('stops on an empty page even if the total still says more', async () => {
    const fetchPage = vi.fn(async () => ({ items: [] as number[], total: 10 }));
    expect(await fetchAllPages(fetchPage)).toEqual([]);
    expect(fetchPage).toHaveBeenCalledTimes(1);
  });
});
