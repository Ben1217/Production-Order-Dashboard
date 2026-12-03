import { describe, expect, it } from 'vitest';
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE, resolvePage } from '../src/domain/pagination.js';

describe('resolvePage', () => {
  it('exposes the documented page size limits', () => {
    expect(DEFAULT_PAGE_SIZE).toBe(25);
    expect(MAX_PAGE_SIZE).toBe(100);
  });

  it('reports a single empty page when nothing matches', () => {
    expect(resolvePage(0, 1, 25)).toEqual({
      page: 1,
      pageSize: 25,
      totalItems: 0,
      totalPages: 1,
      offset: 0,
    });
  });

  it('computes the page count and the offset of the requested page', () => {
    expect(resolvePage(51, 2, 25)).toEqual({
      page: 2,
      pageSize: 25,
      totalItems: 51,
      totalPages: 3,
      offset: 25,
    });
  });

  it('clamps a page past the end to the last page', () => {
    expect(resolvePage(51, 9, 25)).toMatchObject({ page: 3, totalPages: 3, offset: 50 });
  });

  it('clamps a page below 1 to the first page', () => {
    expect(resolvePage(10, 0, 25)).toMatchObject({ page: 1, offset: 0 });
  });

  it('uses the default page and page size when they are omitted', () => {
    expect(resolvePage(30)).toMatchObject({ page: 1, pageSize: DEFAULT_PAGE_SIZE, totalPages: 2 });
  });
});
