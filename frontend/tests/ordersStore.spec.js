import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';

vi.mock('../src/api/ordersApi.js', () => ({
  listOrders: vi.fn(),
  createOrder: vi.fn(),
  updateOrder: vi.fn(),
  updateOrderStatus: vi.fn(),
  deleteOrder: vi.fn(),
  exportOrdersCsv: vi.fn(),
}));

vi.mock('../src/utils/download.js', () => ({
  downloadFile: vi.fn(),
}));

import * as ordersApi from '../src/api/ordersApi.js';
import { downloadFile } from '../src/utils/download.js';
import { useOrdersStore } from '../src/stores/orders.js';

function buildListResult(orderNumbers, pagination = {}) {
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
    pagination: {
      page: 1,
      pageSize: 25,
      totalItems: orderNumbers.length,
      totalPages: 1,
      ...pagination,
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

function apiError(status, message) {
  return Object.assign(new Error(message), { status });
}

function orderNumbersIn(store) {
  return store.orders.map((order) => order.order_number);
}

function lastListCall() {
  return vi.mocked(ordersApi.listOrders).mock.lastCall[0];
}

describe('orders store', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.resetAllMocks();
    vi.mocked(ordersApi.listOrders).mockResolvedValue(buildListResult([]));
  });

  afterEach(() => {
    vi.useRealTimers();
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

      expect(store.loadError).toBeNull();
      expect(orderNumbersIn(store)).toEqual(['PO-NEW']);
    });

    it('reports a list failure as loadError, separate from action errors', async () => {
      const store = useOrdersStore();
      vi.mocked(ordersApi.listOrders).mockRejectedValueOnce(new Error('Network down'));

      await store.loadOrders();

      expect(store.loadError).toBe('Network down');
      expect(store.error).toBeNull();
      expect(store.loading).toBe(false);
    });

    it('clears loadError once a reload succeeds', async () => {
      const store = useOrdersStore();
      vi.mocked(ordersApi.listOrders).mockRejectedValueOnce(new Error('Network down'));
      await store.loadOrders();

      await store.loadOrders();

      expect(store.loadError).toBeNull();
    });
  });

  describe('pagination', () => {
    it('requests the first page at the default page size', async () => {
      const store = useOrdersStore();

      await store.loadOrders();

      expect(lastListCall()).toMatchObject({ page: 1, pageSize: 25 });
    });

    it('stores the pagination metadata returned by the server', async () => {
      const store = useOrdersStore();
      vi.mocked(ordersApi.listOrders).mockResolvedValueOnce(
        buildListResult(['PO-1'], { totalItems: 60, totalPages: 3 }),
      );

      await store.loadOrders();

      expect(store.pagination).toEqual({ page: 1, pageSize: 25, totalItems: 60, totalPages: 3 });
    });

    it('loads the requested page', async () => {
      const store = useOrdersStore();
      vi.mocked(ordersApi.listOrders).mockResolvedValueOnce(buildListResult([], { page: 3, totalPages: 4 }));

      await store.setPage(3);

      expect(lastListCall().page).toBe(3);
      expect(store.filters.page).toBe(3);
    });

    it('returns to page 1 when the page size changes', async () => {
      const store = useOrdersStore();
      vi.mocked(ordersApi.listOrders).mockResolvedValueOnce(buildListResult([], { page: 3, totalPages: 4 }));
      await store.setPage(3);

      await store.setPageSize(50);

      expect(lastListCall()).toMatchObject({ page: 1, pageSize: 50 });
    });

    it.each([
      ['a status filter', (store) => store.setStatuses(['pending'])],
      ['a priority filter', (store) => store.setFilter('priority_tier', 'urgent')],
      ['the sort column', (store) => store.setSort('due_date')],
      ['a filter reset', (store) => store.resetFilters()],
    ])('returns to page 1 when %s changes', async (_label, change) => {
      const store = useOrdersStore();
      vi.mocked(ordersApi.listOrders).mockResolvedValueOnce(buildListResult([], { page: 2, totalPages: 3 }));
      await store.setPage(2);

      await change(store);

      expect(lastListCall().page).toBe(1);
    });

    it('keeps the chosen page size when filters are reset', async () => {
      const store = useOrdersStore();
      await store.setPageSize(100);

      await store.resetFilters();

      expect(lastListCall().pageSize).toBe(100);
    });

    it('follows the server when it clamps a page that no longer exists', async () => {
      const store = useOrdersStore();
      vi.mocked(ordersApi.listOrders).mockResolvedValueOnce(buildListResult([], { page: 2, totalPages: 2 }));

      await store.setPage(5);

      expect(store.filters.page).toBe(2);
      expect(store.pagination.page).toBe(2);
    });
  });

  describe('search', () => {
    it('updates the search text at once but waits for typing to pause before loading', async () => {
      vi.useFakeTimers();
      const store = useOrdersStore();

      store.setSearch('ge');
      store.setSearch('gear');

      expect(store.filters.search).toBe('gear');
      expect(ordersApi.listOrders).not.toHaveBeenCalled();

      await vi.advanceTimersByTimeAsync(300);

      expect(ordersApi.listOrders).toHaveBeenCalledTimes(1);
      expect(lastListCall()).toMatchObject({ search: 'gear', page: 1 });
    });

    it('drops a pending search load when another load starts first', async () => {
      vi.useFakeTimers();
      const store = useOrdersStore();

      store.setSearch('gear');
      await store.setStatuses(['pending']);
      await vi.advanceTimersByTimeAsync(300);

      expect(ordersApi.listOrders).toHaveBeenCalledTimes(1);
      expect(lastListCall()).toMatchObject({ search: 'gear', statuses: ['pending'] });
    });
  });

  describe('addOrder', () => {
    it('creates the order, announces it, and reloads the list', async () => {
      const store = useOrdersStore();
      vi.mocked(ordersApi.createOrder).mockResolvedValueOnce({ id: 9, order_number: 'PO-NEW-9' });

      const created = await store.addOrder({ product_name: 'Gear Hub' });

      expect(created.order_number).toBe('PO-NEW-9');
      expect(store.notice).toBe('Order PO-NEW-9 created.');
      expect(ordersApi.listOrders).toHaveBeenCalledTimes(1);
      expect(store.submitting).toBe(false);
    });

    it('rethrows a failure for the form to show, without a page-level error', async () => {
      const store = useOrdersStore();
      const failure = apiError(400, 'SKU is required.');
      vi.mocked(ordersApi.createOrder).mockRejectedValueOnce(failure);

      await expect(store.addOrder({})).rejects.toBe(failure);

      expect(store.error).toBeNull();
      expect(store.notice).toBeNull();
      expect(store.submitting).toBe(false);
      expect(ordersApi.listOrders).not.toHaveBeenCalled();
    });
  });

  describe('due-date filter', () => {
    it('starts at "all", counts as a filter once set, and is cleared by a reset', async () => {
      const store = useOrdersStore();
      expect(store.filters.due).toBe('all');

      await store.setFilter('due', 'overdue');
      expect(lastListCall()).toMatchObject({ due: 'overdue', page: 1 });
      expect(store.hasActiveFilters).toBe(true);

      await store.resetFilters();
      expect(store.filters.due).toBe('all');
      expect(store.hasActiveFilters).toBe(false);
    });
  });

  describe('saveOrder', () => {
    it('saves the changes, announces them, reloads the list and returns the updated order', async () => {
      const store = useOrdersStore();
      vi.mocked(ordersApi.updateOrder).mockResolvedValueOnce({ id: 4, order_number: 'PO-4', quantity: 90 });

      const updated = await store.saveOrder(4, { quantity: 90 });

      expect(ordersApi.updateOrder).toHaveBeenCalledWith(4, { quantity: 90 });
      expect(updated).toMatchObject({ id: 4, quantity: 90 });
      expect(store.notice).toBe('Order PO-4 updated.');
      expect(ordersApi.listOrders).toHaveBeenCalledTimes(1);
    });

    it('uses the caller\'s wording for the announcement', async () => {
      const store = useOrdersStore();
      vi.mocked(ordersApi.updateOrder).mockResolvedValueOnce({ id: 4, order_number: 'PO-4' });

      await store.saveOrder(4, { completed_quantity: 5 }, { describe: (order) => `Logged ${order.order_number}.` });

      expect(store.notice).toBe('Logged PO-4.');
    });

    it('rethrows a refused change for the form to show, without a page-level error or a reload', async () => {
      const store = useOrdersStore();
      const failure = apiError(400, 'Quantity cannot be less than the 30 units already produced.');
      vi.mocked(ordersApi.updateOrder).mockRejectedValueOnce(failure);

      await expect(store.saveOrder(4, { quantity: 5 })).rejects.toBe(failure);

      expect(store.error).toBeNull();
      expect(store.notice).toBeNull();
      expect(ordersApi.listOrders).not.toHaveBeenCalled();
    });

    it.each([
      [404, 'Production order #4 was not found.'],
      [409, 'Cannot modify order #4 while in terminal status "completed".'],
    ])('reloads the list, then rethrows, when the order changed elsewhere (%i)', async (status, message) => {
      const store = useOrdersStore();
      const failure = apiError(status, message);
      vi.mocked(ordersApi.updateOrder).mockRejectedValueOnce(failure);

      await expect(store.saveOrder(4, { quantity: 5 })).rejects.toBe(failure);

      expect(ordersApi.listOrders).toHaveBeenCalledTimes(1);
      expect(store.error).toBeNull();
    });

    it('returns null, changing nothing, when the session ended while saving', async () => {
      const store = useOrdersStore();
      const reply = createDeferred();
      vi.mocked(ordersApi.updateOrder).mockReturnValueOnce(reply.promise);

      const saving = store.saveOrder(4, { quantity: 5 });
      store.reset();
      reply.resolve({ id: 4, order_number: 'PO-4' });

      expect(await saving).toBeNull();
      expect(store.notice).toBeNull();
      expect(ordersApi.listOrders).not.toHaveBeenCalled();
    });
  });

  describe('exportCsv', () => {
    it('downloads the orders matching the current filters and announces the file', async () => {
      const store = useOrdersStore();
      await store.setFilter('due', 'due_soon');
      const blob = new Blob(['csv']);
      vi.mocked(ordersApi.exportOrdersCsv).mockResolvedValueOnce({ blob, filename: 'orders.csv' });

      expect(await store.exportCsv()).toBe(true);

      expect(ordersApi.exportOrdersCsv).toHaveBeenCalledWith(expect.objectContaining({ due: 'due_soon' }));
      expect(downloadFile).toHaveBeenCalledWith(blob, 'orders.csv');
      expect(store.notice).toBe('Downloaded orders.csv.');
      expect(store.exporting).toBe(false);
    });

    it('reports a failed export as a page-level error', async () => {
      const store = useOrdersStore();
      vi.mocked(ordersApi.exportOrdersCsv).mockRejectedValueOnce(apiError(500, 'Export failed.'));

      expect(await store.exportCsv()).toBe(false);

      expect(downloadFile).not.toHaveBeenCalled();
      expect(store.error).toBe('Export failed.');
      expect(store.exporting).toBe(false);
    });
  });

  describe('changeOrderStatus', () => {
    it('announces the new status and reloads the list', async () => {
      const store = useOrdersStore();
      vi.mocked(ordersApi.updateOrderStatus).mockResolvedValueOnce({
        id: 1,
        order_number: 'PO-1',
        status: 'in_progress',
      });

      const succeeded = await store.changeOrderStatus(1, 'in_progress');

      expect(succeeded).toBe(true);
      expect(ordersApi.updateOrderStatus).toHaveBeenCalledWith(1, 'in_progress');
      expect(store.notice).toBe('Order PO-1 moved to In Progress.');
      expect(ordersApi.listOrders).toHaveBeenCalledTimes(1);
      expect(store.updatingIds).toEqual([]);
    });

    it('marks the row as updating while the request is in flight', async () => {
      const store = useOrdersStore();
      const pending = createDeferred();
      vi.mocked(ordersApi.updateOrderStatus).mockReturnValueOnce(pending.promise);

      const change = store.changeOrderStatus(4, 'on_hold');
      expect(store.updatingIds).toEqual([4]);

      pending.resolve({ id: 4, order_number: 'PO-4', status: 'on_hold' });
      await change;
      expect(store.updatingIds).toEqual([]);
    });

    it('reports a failure and reloads when the order changed elsewhere', async () => {
      const store = useOrdersStore();
      vi.mocked(ordersApi.updateOrderStatus).mockRejectedValueOnce(
        apiError(409, 'Cannot transition order from completed to in_progress.'),
      );

      const succeeded = await store.changeOrderStatus(1, 'in_progress');

      expect(succeeded).toBe(false);
      expect(store.error).toBe('Cannot transition order from completed to in_progress.');
      expect(store.notice).toBeNull();
      expect(ordersApi.listOrders).toHaveBeenCalledTimes(1);
    });

    it('does not reload after a failure that left the list unchanged', async () => {
      const store = useOrdersStore();
      vi.mocked(ordersApi.updateOrderStatus).mockRejectedValueOnce(apiError(0, 'Unable to reach the server.'));

      await store.changeOrderStatus(1, 'in_progress');

      expect(store.error).toBe('Unable to reach the server.');
      expect(ordersApi.listOrders).not.toHaveBeenCalled();
    });
  });

  describe('removeOrder', () => {
    it('deletes the order, announces it by order number, and reloads', async () => {
      const store = useOrdersStore();
      vi.mocked(ordersApi.listOrders).mockResolvedValueOnce(buildListResult(['PO-1', 'PO-2']));
      await store.loadOrders();
      vi.mocked(ordersApi.deleteOrder).mockResolvedValueOnce(undefined);

      const succeeded = await store.removeOrder(2);

      expect(succeeded).toBe(true);
      expect(ordersApi.deleteOrder).toHaveBeenCalledWith(2);
      expect(store.notice).toBe('Order PO-2 deleted.');
      expect(ordersApi.listOrders).toHaveBeenCalledTimes(2);
    });

    it('reloads when the order was already deleted elsewhere', async () => {
      const store = useOrdersStore();
      vi.mocked(ordersApi.deleteOrder).mockRejectedValueOnce(apiError(404, 'Production order 2 was not found.'));

      const succeeded = await store.removeOrder(2);

      expect(succeeded).toBe(false);
      expect(store.error).toBe('Production order 2 was not found.');
      expect(ordersApi.listOrders).toHaveBeenCalledTimes(1);
    });
  });

  describe('messages', () => {
    it('clears the notice and the action error on request', async () => {
      const store = useOrdersStore();
      vi.mocked(ordersApi.createOrder).mockResolvedValueOnce({ id: 1, order_number: 'PO-1' });
      await store.addOrder({});
      vi.mocked(ordersApi.deleteOrder).mockRejectedValueOnce(apiError(500, 'Boom'));
      await store.removeOrder(1);

      store.clearNotice();
      store.clearError();

      expect(store.notice).toBeNull();
      expect(store.error).toBeNull();
    });
  });

  describe('last loaded time', () => {
    it('records when the list last loaded successfully', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-12-04T10:42:00Z'));
      const store = useOrdersStore();
      expect(store.lastLoadedAt).toBeNull();

      await store.loadOrders();

      expect(store.lastLoadedAt).toEqual(new Date('2026-12-04T10:42:00Z'));
    });

    it('keeps the previous time when a refresh fails', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-12-04T10:42:00Z'));
      const store = useOrdersStore();
      await store.loadOrders();
      vi.setSystemTime(new Date('2026-12-04T10:50:00Z'));
      vi.mocked(ordersApi.listOrders).mockRejectedValueOnce(apiError(500, 'Boom'));

      await store.loadOrders();

      expect(store.loadError).toBe('Boom');
      expect(store.lastLoadedAt).toEqual(new Date('2026-12-04T10:42:00Z'));
    });
  });

  describe('reset (on sign-out)', () => {
    it('forgets the loaded orders, filters, and messages', async () => {
      const store = useOrdersStore();
      vi.mocked(ordersApi.listOrders).mockResolvedValue(buildListResult(['PO-1', 'PO-2'], { totalPages: 3 }));
      await store.setStatuses(['pending']);
      vi.mocked(ordersApi.deleteOrder).mockRejectedValueOnce(apiError(500, 'Boom'));
      await store.removeOrder(1);

      store.reset();

      expect(store.orders).toEqual([]);
      expect(store.summary.total).toBe(0);
      expect(store.pagination).toEqual({ page: 1, pageSize: 25, totalItems: 0, totalPages: 1 });
      expect(store.filters.statuses).toEqual([]);
      expect(store.error).toBeNull();
      expect(store.loadError).toBeNull();
      expect(store.notice).toBeNull();
      expect(store.loading).toBe(false);
      expect(store.lastLoadedAt).toBeNull();
    });

    it('drops a response that arrives after the reset', async () => {
      const store = useOrdersStore();
      const pending = createDeferred();
      vi.mocked(ordersApi.listOrders).mockReturnValueOnce(pending.promise);
      const load = store.loadOrders();

      store.reset();
      pending.resolve(buildListResult(['PO-LATE']));
      await load;

      expect(store.orders).toEqual([]);
      expect(store.loading).toBe(false);
    });

    it('ignores a status change that finishes after the reset', async () => {
      const store = useOrdersStore();
      const pending = createDeferred();
      vi.mocked(ordersApi.updateOrderStatus).mockReturnValueOnce(pending.promise);
      const change = store.changeOrderStatus(1, 'in_progress');

      store.reset();
      pending.resolve({ id: 1, order_number: 'PO-OLD', status: 'in_progress' });
      await change;

      expect(store.notice).toBeNull();
      expect(store.updatingIds).toEqual([]);
      expect(ordersApi.listOrders).not.toHaveBeenCalled();
    });

    it('ignores a failed delete that finishes after the reset', async () => {
      const store = useOrdersStore();
      const pending = createDeferred();
      vi.mocked(ordersApi.deleteOrder).mockReturnValueOnce(pending.promise);
      const removal = store.removeOrder(1);

      store.reset();
      pending.reject(apiError(404, 'Production order 1 was not found.'));

      await expect(removal).resolves.toBe(false);
      expect(store.error).toBeNull();
      expect(ordersApi.listOrders).not.toHaveBeenCalled();
    });

    it('ignores a create that finishes after the reset, without touching the next session', async () => {
      const store = useOrdersStore();
      const stale = createDeferred();
      vi.mocked(ordersApi.createOrder)
        .mockReturnValueOnce(stale.promise)
        .mockReturnValueOnce(createDeferred().promise);
      const staleCreate = store.addOrder({ product_name: 'Old session' });
      store.reset();
      store.addOrder({ product_name: 'New session' });

      stale.reject(apiError(401, 'Your session has expired. Please sign in again.'));

      await expect(staleCreate).resolves.toBeNull();
      expect(store.submitting).toBe(true);
      expect(store.error).toBeNull();
      expect(store.notice).toBeNull();
    });

    it('cancels a search that is still waiting to run', async () => {
      vi.useFakeTimers();
      const store = useOrdersStore();
      store.setSearch('gear');

      store.reset();
      await vi.runAllTimersAsync();

      expect(ordersApi.listOrders).not.toHaveBeenCalled();
      expect(store.filters.search).toBe('');
    });
  });
});
