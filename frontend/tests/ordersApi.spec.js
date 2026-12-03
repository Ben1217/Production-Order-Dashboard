import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ApiError,
  createOrder,
  deleteOrder,
  listOrders,
  updateOrderStatus,
} from '../src/api/ordersApi.js';

function mockResponse({ status = 200, contentType = 'application/json', body = null } = {}) {
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: { get: (name) => (name.toLowerCase() === 'content-type' ? contentType : null) },
    json: async () => body,
  };
}

function createJsonFetchMock(body) {
  return vi.fn(async () => mockResponse({ body }));
}

function requestedSearchParams(fetchMock) {
  const [url] = fetchMock.mock.calls[0];
  return new URL(url, 'http://localhost').searchParams;
}

async function captureError(promise) {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('Expected the request to fail.');
}

describe('ordersApi', () => {
  let fetchMock;

  beforeEach(() => {
    fetchMock = createJsonFetchMock({ orders: [], summary: {}, pagination: {} });
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe('listOrders', () => {
    it('sends the selected statuses as one comma-separated status param', async () => {
      await listOrders({ statuses: ['pending', 'on_hold'], priority_tier: 'all', search: '' });

      expect(requestedSearchParams(fetchMock).getAll('status')).toEqual(['pending,on_hold']);
    });

    it('omits the status param when no statuses are selected', async () => {
      await listOrders({ statuses: [], priority_tier: 'all', search: '' });

      expect(requestedSearchParams(fetchMock).has('status')).toBe(false);
    });

    it('sends the status param alongside the other filters', async () => {
      await listOrders({
        statuses: ['completed'],
        priority_tier: 'high',
        search: '  gear  ',
        sortBy: 'due_date',
        sortDir: 'asc',
      });

      expect(Object.fromEntries(requestedSearchParams(fetchMock))).toEqual({
        status: 'completed',
        priority_tier: 'high',
        search: 'gear',
        sortBy: 'due_date',
        sortDir: 'asc',
      });
    });

    it('sends the page and page size', async () => {
      await listOrders({ statuses: [], page: 3, pageSize: 50 });

      const params = requestedSearchParams(fetchMock);
      expect(params.get('page')).toBe('3');
      expect(params.get('pageSize')).toBe('50');
    });

    it('does not send a JSON content type on requests without a body', async () => {
      await listOrders({});

      const [, options] = fetchMock.mock.calls[0];
      expect(options.method ?? 'GET').toBe('GET');
      expect(options.headers['Content-Type']).toBeUndefined();
    });
  });

  describe('mutations', () => {
    it('creates an order with a JSON body and returns the created order', async () => {
      fetchMock.mockResolvedValueOnce(mockResponse({ status: 201, body: { order: { id: 7 } } }));

      const order = await createOrder({ product_name: 'Gear Hub' });

      const [url, options] = fetchMock.mock.calls[0];
      expect(url).toBe('/api/orders');
      expect(options.method).toBe('POST');
      expect(options.headers['Content-Type']).toBe('application/json');
      expect(JSON.parse(options.body)).toEqual({ product_name: 'Gear Hub' });
      expect(order).toEqual({ id: 7 });
    });

    it('updates the status with PATCH /api/orders/:id, as the brief specifies', async () => {
      fetchMock.mockResolvedValueOnce(mockResponse({ body: { order: { id: 3, status: 'in_progress' } } }));

      const order = await updateOrderStatus(3, 'in_progress');

      const [url, options] = fetchMock.mock.calls[0];
      expect(url).toBe('/api/orders/3');
      expect(options.method).toBe('PATCH');
      expect(JSON.parse(options.body)).toEqual({ status: 'in_progress' });
      expect(order.status).toBe('in_progress');
    });

    it('resolves a 204 No Content delete without a body', async () => {
      fetchMock.mockResolvedValueOnce(mockResponse({ status: 204, contentType: null }));

      await expect(deleteOrder(3)).resolves.toBeUndefined();
      expect(fetchMock.mock.calls[0][1].method).toBe('DELETE');
    });
  });

  describe('errors', () => {
    it('turns an API error body into an ApiError with status, code, and details', async () => {
      fetchMock.mockResolvedValueOnce(
        mockResponse({
          status: 409,
          body: {
            error: {
              code: 'INVALID_STATUS_TRANSITION',
              message: 'Cannot transition order.',
              details: { fromStatus: 'completed' },
            },
          },
        }),
      );

      const error = await captureError(updateOrderStatus(1, 'in_progress'));

      expect(error).toBeInstanceOf(ApiError);
      expect(error).toMatchObject({
        status: 409,
        code: 'INVALID_STATUS_TRANSITION',
        message: 'Cannot transition order.',
        details: { fromStatus: 'completed' },
      });
    });

    it('reports an unreachable server with a friendly message', async () => {
      fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));

      const error = await captureError(listOrders({}));

      expect(error).toBeInstanceOf(ApiError);
      expect(error.code).toBe('NETWORK_ERROR');
      expect(error.status).toBe(0);
      expect(error.message).toMatch(/unable to reach the server/i);
    });

    it('explains a non-JSON server failure instead of showing a raw status', async () => {
      fetchMock.mockResolvedValueOnce(mockResponse({ status: 502, contentType: 'text/plain' }));

      const error = await captureError(listOrders({}));

      expect(error.code).toBe('HTTP_ERROR');
      expect(error.message).toMatch(/HTTP 502/);
      expect(error.message).toMatch(/try again/i);
    });

    it('rejects a successful response that is not JSON', async () => {
      fetchMock.mockResolvedValueOnce(mockResponse({ status: 200, contentType: 'text/html' }));

      const error = await captureError(listOrders({}));

      expect(error.code).toBe('INVALID_RESPONSE');
    });
  });
});
