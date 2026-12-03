import { request } from './httpClient.js';

export { ApiError } from './httpClient.js';

/**
 * @param {{
 *   statuses?: string[], priority_tier?: string, workstation?: string, search?: string,
 *   sortBy?: string, sortDir?: string, page?: number, pageSize?: number
 * }} filters
 * @returns {Promise<{ orders: object[], summary: object, pagination: object }>}
 */
export async function listOrders(filters = {}) {
  const params = new URLSearchParams();

  const statuses = Array.isArray(filters.statuses) ? filters.statuses : [];
  if (statuses.length > 0) {
    params.set('status', statuses.join(','));
  }
  if (filters.priority_tier && filters.priority_tier !== 'all') {
    params.set('priority_tier', filters.priority_tier);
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
  if (filters.page) {
    params.set('page', String(filters.page));
  }
  if (filters.pageSize) {
    params.set('pageSize', String(filters.pageSize));
  }

  const query = params.toString();
  return request(`/orders${query ? `?${query}` : ''}`);
}

export async function createOrder(orderPayload) {
  const data = await request('/orders', { method: 'POST', json: orderPayload });
  return data.order;
}

/**
 * Moves an order to another status with PATCH /api/orders/:id. The server checks that
 * the move is allowed and recomputes the priority score.
 */
export async function updateOrderStatus(id, status) {
  const data = await request(`/orders/${id}`, { method: 'PATCH', json: { status } });
  return data.order;
}

export async function deleteOrder(id) {
  await request(`/orders/${id}`, { method: 'DELETE' });
}
