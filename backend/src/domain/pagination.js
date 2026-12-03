export const DEFAULT_PAGE_SIZE = 25;
export const MAX_PAGE_SIZE = 100;

/**
 * Resolves the requested page of a result set.
 * A page past the end is clamped to the last page (and below 1 to the first),
 * so a client whose last row was just deleted still receives data.
 *
 * @param {number} totalItems
 * @param {number} [requestedPage=1]
 * @param {number} [pageSize=DEFAULT_PAGE_SIZE]
 * @returns {{ page: number, pageSize: number, totalItems: number, totalPages: number, offset: number }}
 */
export function resolvePage(totalItems, requestedPage = 1, pageSize = DEFAULT_PAGE_SIZE) {
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const page = Math.min(Math.max(1, requestedPage), totalPages);

  return {
    page,
    pageSize,
    totalItems,
    totalPages,
    offset: (page - 1) * pageSize,
  };
}
