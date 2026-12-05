import { request, requestFile } from './httpClient.js';

export { ApiError } from './httpClient.js';

/** Used when the server does not name the exported file. */
const DEFAULT_EXPORT_FILENAME = 'production-orders.csv';

/**
 * The filter and sort query parameters shared by the list and the CSV export, so an export
 * always matches what the list shows.
 */
function buildFilterParams(filters) {
  const params = new URLSearchParams();

  const statuses = Array.isArray(filters.statuses) ? filters.statuses : [];
  if (statuses.length > 0) {
    params.set('status', statuses.join(','));
  }
  if (filters.priority_tier && filters.priority_tier !== 'all') {
    params.set('priority_tier', filters.priority_tier);
  }
  if (filters.due && filters.due !== 'all') {
    params.set('due', filters.due);
  }
  if (filters.workstation) {
    params.set('workstation', filters.workstation);
  }
  if (filters.search && filters.search.trim()) {
    params.set('search', filters.search.trim());
  }
  if (filters.sortBy) {
    params.set('sortBy', filters.sortBy);
  }
  if (filters.sortDir) {
    params.set('sortDir', filters.sortDir);
  }
  return params;
}

function withQuery(path, params) {
  const query = params.toString();
  return `${path}${query ? `?${query}` : ''}`;
}

/**
 * @param {{
 *   statuses?: string[], priority_tier?: string, due?: string, workstation?: string,
 *   search?: string, sortBy?: string, sortDir?: string, page?: number, pageSize?: number
 * }} filters
 * @returns {Promise<{ orders: object[], summary: object, pagination: object }>}
 */
export async function listOrders(filters = {}) {
  const params = buildFilterParams(filters);
  if (filters.page) {
    params.set('page', String(filters.page));
  }
  if (filters.pageSize) {
    params.set('pageSize', String(filters.pageSize));
  }
  return request(withQuery('/orders', params));
}

/** One order with its priority score breakdown. */
export async function getOrder(id) {
  const data = await request(`/orders/${id}`);
  return data.order;
}

/** The order's history, newest first. */
export async function getOrderActivity(id) {
  const data = await request(`/orders/${id}/activity`);
  return data.activity;
}

export async function createOrder(orderPayload) {
  const data = await request('/orders', { method: 'POST', json: orderPayload });
  return data.order;
}

/**
 * Saves changes to an order with PATCH /api/orders/:id: edited fields, produced units
 * (`completed_quantity`) and/or a status. The server checks every rule and returns the
 * updated order.
 */
export async function updateOrder(id, changes) {
  const data = await request(`/orders/${id}`, { method: 'PATCH', json: changes });
  return data.order;
}

/**
 * Moves an order to another status with PATCH /api/orders/:id. The server checks that
 * the move is allowed and recomputes the priority score.
 */
export async function updateOrderStatus(id, status) {
  return updateOrder(id, { status });
}

export async function deleteOrder(id) {
  await request(`/orders/${id}`, { method: 'DELETE' });
}

/**
 * Every order matching the filters and sort (all pages) as a CSV file.
 *
 * @returns {Promise<{ blob: Blob, filename: string }>}
 */
export async function exportOrdersCsv(filters = {}) {
  const file = await requestFile(withQuery('/orders/export.csv', buildFilterParams(filters)), {
    accept: 'text/csv',
  });
  return { blob: file.blob, filename: file.filename ?? DEFAULT_EXPORT_FILENAME };
}
