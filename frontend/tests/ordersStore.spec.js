import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';

vi.mock('../src/api/ordersApi.js', () => ({
  listOrders: vi.fn(),
  createOrder: vi.fn(),
  updateOrder: vi.fn(),
  transitionOrderStatus: vi.fn(),
  deleteOrder: vi.fn(),
}));

import * as ordersApi from '../src/api/ordersApi.js';
import { useOrdersStore } from '../src/stores/orders.js';

function buildListResult(orderNumbers) {
  return {
    orders: orderNumbers.map((orderNumber, index) => ({ id: index + 1, order_number: orderNumber })),
    summary: {
      total: orderNumbers.length,
      filteredTotal: orderNumbers.length,
      activeCount: 0,
      overdueCount: 0,
      averagePriorityScore: 0,
      byStatus: {},
    },
  };
}

function createDeferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function orderNumbersIn(store) {
  return store.orders.map((order) => order.order_number);
}

describe('orders store', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.mocked(ordersApi.listOrders).mockReset();
    vi.mocked(ordersApi.listOrders).mockResolvedValue(buildListResult([]));
  });

  describe('status filter', () => {
    it('starts with no statuses selected and no active filters', () => {
      const store = useOrdersStore();

      expect(store.filters.statuses).toEqual([]);
      expect(store.hasActiveFilters).toBe(false);
    });

    it('stores a de-duplicated, canonically ordered status list and reloads with it', async () => {
      const store = useOrdersStore();

      await store.setStatuses(['on_hold', 'pending', 'on_hold', 'bogus']);

      expect(store.filters.statuses).toEqual(['pending', 'on_hold']);
      expect(store.hasActiveFilters).toBe(true);
      expect(ordersApi.listOrders).toHaveBeenLastCalledWith(
        expect.objectContaining({ statuses: ['pending', 'on_hold'] }),
      );
    });

    it('replaces the filters object instead of mutating it', async () => {
      const store = useOrdersStore();
      const previousFilters = store.filters;
      const previousStatuses = store.filters.statuses;

      await store.setStatuses(['pending']);

      expect(store.filters).not.toBe(previousFilters);
      expect(previousStatuses).toEqual([]);
    });

    it('clears the selected statuses on resetFilters', async () => {
      const store = useOrdersStore();
      await store.setStatuses(['completed']);

      await store.resetFilters();

      expect(store.filters.statuses).toEqual([]);
      expect(store.hasActiveFilters).toBe(false);
    });
  });

  describe('loadOrders', () => {
    it('keeps the newest response when an older request finishes last', async () => {
      const store = useOrdersStore();
      const older = createDeferred();
      const newer = createDeferred();
      vi.mocked(ordersApi.listOrders)
        .mockReturnValueOnce(older.promise)
        .mockReturnValueOnce(newer.promise);

      const olderLoad = store.loadOrders();
      const newerLoad = store.loadOrders();

      newer.resolve(buildListResult(['PO-NEW']));
      await newerLoad;
      older.resolve(buildListResult(['PO-OLD']));
      await olderLoad;

      expect(orderNumbersIn(store)).toEqual(['PO-NEW']);
      expect(store.loading).toBe(false);
    });

    it('stays loading until the newest request finishes', async () => {
      const store = useOrdersStore();
      const older = createDeferred();
      const newer = createDeferred();
      vi.mocked(ordersApi.listOrders)
        .mockReturnValueOnce(older.promise)
        .mockReturnValueOnce(newer.promise);

      const olderLoad = store.loadOrders();
      const newerLoad = store.loadOrders();

      older.resolve(buildListResult(['PO-OLD']));
      await olderLoad;
      expect(store.loading).toBe(true);
      expect(orderNumbersIn(store)).toEqual([]);

      newer.resolve(buildListResult(['PO-NEW']));
      await newerLoad;
      expect(store.loading).toBe(false);
      expect(orderNumbersIn(store)).toEqual(['PO-NEW']);
    });

    it('ignores an error from an outdated request', async () => {
      const store = useOrdersStore();
      const older = createDeferred();
      const newer = createDeferred();
      vi.mocked(ordersApi.listOrders)
        .mockReturnValueOnce(older.promise)
        .mockReturnValueOnce(newer.promise);

      const olderLoad = store.loadOrders();
      const newerLoad = store.loadOrders();

      newer.resolve(buildListResult(['PO-NEW']));
      await newerLoad;
      older.reject(new Error('Network down'));
      await olderLoad;

      expect(store.error).toBeNull();
      expect(orderNumbersIn(store)).toEqual(['PO-NEW']);
    });

    it('reports an error from the latest request', async () => {
      const store = useOrdersStore();
      vi.mocked(ordersApi.listOrders).mockRejectedValueOnce(new Error('Network down'));

      await store.loadOrders();

      expect(store.error).toBe('Network down');
      expect(store.loading).toBe(false);
    });
  });
});
