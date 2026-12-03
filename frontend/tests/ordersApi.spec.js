import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { listOrders } from '../src/api/ordersApi.js';

function createJsonFetchMock(body) {
  return vi.fn(async () => ({
    status: 200,
    ok: true,
    headers: { get: () => 'application/json' },
    json: async () => body,
  }));
}

function requestedSearchParams(fetchMock) {
  const [url] = fetchMock.mock.calls[0];
  return new URL(url, 'http://localhost').searchParams;
}

describe('ordersApi.listOrders', () => {
  let fetchMock;

  beforeEach(() => {
    fetchMock = createJsonFetchMock({ orders: [], summary: {} });
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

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
});
