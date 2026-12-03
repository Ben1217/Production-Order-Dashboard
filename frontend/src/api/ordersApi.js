const API_BASE_URL = (import.meta.env?.VITE_API_BASE_URL || '/api').replace(/\/$/, '');

export class ApiError extends Error {
  constructor(message, { status = 500, code = 'API_ERROR', details = null } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function request(path, options = {}) {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  });

  if (response.status === 204) {
    return null;
  }

  let payload = null;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    payload = await response.json();
  }

  if (!response.ok) {
    const errBody = payload?.error;
    throw new ApiError(errBody?.message || `Request failed with status ${response.status}`, {
      status: response.status,
      code: errBody?.code || 'HTTP_ERROR',
      details: errBody?.details ?? null,
    });
  }

  return payload;
}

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

  const query = params.toString();
  return request(`/orders${query ? `?${query}` : ''}`);
}

export async function createOrder(orderPayload) {
  const data = await request('/orders', {
    method: 'POST',
    body: JSON.stringify(orderPayload),
  });
  return data.order;
}

export async function updateOrder(id, orderPayload) {
  const data = await request(`/orders/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(orderPayload),
  });
  return data.order;
}

export async function transitionOrderStatus(id, status) {
  const data = await request(`/orders/${id}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status }),
  });
  return data.order;
}

export async function deleteOrder(id) {
  await request(`/orders/${id}`, {
    method: 'DELETE',
  });
}
