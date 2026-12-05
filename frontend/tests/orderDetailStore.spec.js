import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';

vi.mock('../src/api/ordersApi.js', () => ({
  listOrders: vi.fn(),
  getOrder: vi.fn(),
  getOrderActivity: vi.fn(),
  updateOrder: vi.fn(),
}));

import * as ordersApi from '../src/api/ordersApi.js';
import { useOrderDetailStore } from '../src/stores/orderDetail.js';
import { useOrdersStore } from '../src/stores/orders.js';

const ORDER = Object.freeze({ id: 3, order_number: 'PO-3', quantity: 100, completed_quantity: 0 });
const HISTORY = Object.freeze([{ id: 1, event_type: 'created' }]);

function createDeferred() {
  let resolve;
  const promise = new Promise((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

function apiError(status, message) {
  return Object.assign(new Error(message), { status });
}

describe('order detail store', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.resetAllMocks();
    vi.mocked(ordersApi.listOrders).mockResolvedValue({ orders: [], summary: {}, pagination: { page: 1 } });
    vi.mocked(ordersApi.getOrder).mockResolvedValue(ORDER);
    vi.mocked(ordersApi.getOrderActivity).mockResolvedValue(HISTORY);
  });

  it('starts closed', () => {
    const detail = useOrderDetailStore();

    expect(detail.isOpen).toBe(false);
    expect(detail.order).toBeNull();
  });

  it('opens an order and loads it with its history', async () => {
    const detail = useOrderDetailStore();

    const opening = detail.open(3);
    expect(detail.isOpen).toBe(true);
    expect(detail.loading).toBe(true);
    await opening;

    expect(ordersApi.getOrder).toHaveBeenCalledWith(3);
    expect(ordersApi.getOrderActivity).toHaveBeenCalledWith(3);
    expect(detail.order).toEqual(ORDER);
    expect(detail.activity).toEqual(HISTORY);
    expect(detail.loading).toBe(false);
    expect(detail.loadError).toBeNull();
  });

  it('explains an order that no longer exists', async () => {
    const detail = useOrderDetailStore();
    vi.mocked(ordersApi.getOrder).mockRejectedValueOnce(apiError(404, 'Production order #3 was not found.'));

    await detail.open(3);

    expect(detail.order).toBeNull();
    expect(detail.loadError).toBe('This order no longer exists. It may have been deleted.');
  });

  it('shows the server message for other load failures', async () => {
    const detail = useOrderDetailStore();
    vi.mocked(ordersApi.getOrder).mockRejectedValueOnce(apiError(0, 'Unable to reach the server.'));

    await detail.open(3);

    expect(detail.loadError).toBe('Unable to reach the server.');
  });

  it('ignores a reply for an order that is no longer open', async () => {
    const detail = useOrderDetailStore();
    const slow = createDeferred();
    vi.mocked(ordersApi.getOrder).mockReturnValueOnce(slow.promise);

    const first = detail.open(3);
    await detail.open(8);
    slow.resolve({ ...ORDER, order_number: 'PO-STALE' });
    await first;

    expect(detail.order).toEqual(ORDER);
  });

  it('forgets the order when closed, even if its reply arrives later', async () => {
    const detail = useOrderDetailStore();
    const slow = createDeferred();
    vi.mocked(ordersApi.getOrder).mockReturnValueOnce(slow.promise);

    const opening = detail.open(3);
    detail.close();
    slow.resolve(ORDER);
    await opening;

    expect(detail.isOpen).toBe(false);
    expect(detail.order).toBeNull();
    expect(detail.loading).toBe(false);
  });

  describe('save', () => {
    it('saves through the orders store, then shows the updated order and its new history', async () => {
      const detail = useOrderDetailStore();
      const orders = useOrdersStore();
      await detail.open(3);
      const updated = { ...ORDER, completed_quantity: 40 };
      const newHistory = [{ id: 2, event_type: 'production_recorded' }, ...HISTORY];
      vi.mocked(ordersApi.updateOrder).mockResolvedValueOnce(updated);
      vi.mocked(ordersApi.getOrderActivity).mockResolvedValueOnce(newHistory);

      const result = await detail.save({ completed_quantity: 40 });

      expect(ordersApi.updateOrder).toHaveBeenCalledWith(3, { completed_quantity: 40 });
      expect(result).toEqual(updated);
      expect(detail.order).toEqual(updated);
      expect(detail.activity).toEqual(newHistory);
      expect(orders.notice).toBe('Order PO-3 updated.');
      expect(detail.saving).toBe(false);
    });

    it('rethrows a rejected save for the form, keeping the order as it was', async () => {
      const detail = useOrderDetailStore();
      await detail.open(3);
      const failure = apiError(400, 'Produced quantity cannot exceed the planned quantity of 100.');
      vi.mocked(ordersApi.updateOrder).mockRejectedValueOnce(failure);

      await expect(detail.save({ completed_quantity: 101 })).rejects.toBe(failure);

      expect(detail.order).toEqual(ORDER);
      expect(detail.saving).toBe(false);
    });

    it('shows the order as it is now when a save fails because it changed elsewhere', async () => {
      const detail = useOrderDetailStore();
      await detail.open(3);
      const failure = apiError(409, 'Cannot modify order #3 while in terminal status "completed".');
      vi.mocked(ordersApi.updateOrder).mockRejectedValueOnce(failure);
      vi.mocked(ordersApi.getOrder).mockResolvedValueOnce({ ...ORDER, status: 'completed', completed_quantity: 100 });

      await expect(detail.save({ quantity: 90 })).rejects.toBe(failure);

      expect(ordersApi.getOrder).toHaveBeenCalledTimes(2);
      expect(detail.order.status).toBe('completed');
      expect(detail.saving).toBe(false);
    });

    it('says the order is gone when a save finds it deleted elsewhere', async () => {
      const detail = useOrderDetailStore();
      await detail.open(3);
      const failure = apiError(404, 'Production order #3 was not found.');
      vi.mocked(ordersApi.updateOrder).mockRejectedValueOnce(failure);
      vi.mocked(ordersApi.getOrder).mockRejectedValueOnce(failure);

      await expect(detail.save({ quantity: 90 })).rejects.toBe(failure);

      expect(detail.loadError).toBe('This order no longer exists. It may have been deleted.');
    });

    it('keeps the updated order when only the history fails to refresh, and says so', async () => {
      const detail = useOrderDetailStore();
      await detail.open(3);
      vi.mocked(ordersApi.updateOrder).mockResolvedValueOnce({ ...ORDER, quantity: 90 });
      vi.mocked(ordersApi.getOrderActivity).mockRejectedValueOnce(apiError(0, 'Unable to reach the server.'));

      await detail.save({ quantity: 90 });

      expect(detail.order.quantity).toBe(90);
      expect(detail.activity).toEqual(HISTORY);
      expect(detail.activityError).toBe('The history could not be refreshed: Unable to reach the server.');
    });
  });
});
