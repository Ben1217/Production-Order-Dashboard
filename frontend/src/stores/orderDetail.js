import { computed, ref } from 'vue';
import { defineStore } from 'pinia';
import * as ordersApi from '../api/ordersApi.js';
import { STALE_ORDER_STATUSES, useOrdersStore } from './orders.js';

const ORDER_GONE_MESSAGE = 'This order no longer exists. It may have been deleted.';

/**
 * The order shown in the detail panel: the order with its priority breakdown, and its
 * history. Changes are saved through the orders store, so the list, the summary and the
 * success message stay in step with the panel.
 */
export const useOrderDetailStore = defineStore('orderDetail', () => {
  const ordersStore = useOrdersStore();

  /** The open order's id; null when the panel is closed. */
  const orderId = ref(null);
  const order = ref(null);
  const activity = ref([]);
  const loading = ref(false);
  /** Why the order could not be loaded; null when it loaded. */
  const loadError = ref(null);
  /** Why the history could not be refreshed after a change; null when it is current. */
  const activityError = ref(null);
  const saving = ref(false);

  const isOpen = computed(() => orderId.value !== null);

  // Replies for an order that is no longer open (closed, or another one opened) are dropped.
  let latestRequestId = 0;

  async function load() {
    const id = orderId.value;
    latestRequestId += 1;
    const requestId = latestRequestId;
    const isLatest = () => requestId === latestRequestId;

    loading.value = true;
    loadError.value = null;
    try {
      const [loadedOrder, history] = await Promise.all([ordersApi.getOrder(id), ordersApi.getOrderActivity(id)]);
      if (!isLatest()) return;
      order.value = loadedOrder;
      activity.value = history;
      activityError.value = null;
    } catch (err) {
      if (!isLatest()) return;
      loadError.value = err.status === 404 ? ORDER_GONE_MESSAGE : err.message || 'The order could not be loaded.';
    } finally {
      if (isLatest()) {
        loading.value = false;
      }
    }
  }

  function clear() {
    order.value = null;
    activity.value = [];
    loadError.value = null;
    activityError.value = null;
    saving.value = false;
  }

  /** Opens the panel for an order and loads it. */
  function open(id) {
    orderId.value = id;
    clear();
    return load();
  }

  function close() {
    latestRequestId += 1;
    orderId.value = null;
    loading.value = false;
    clear();
  }

  async function refreshActivity(id) {
    try {
      const history = await ordersApi.getOrderActivity(id);
      if (orderId.value !== id) return;
      activity.value = history;
      activityError.value = null;
    } catch (err) {
      if (orderId.value !== id) return;
      activityError.value = `The history could not be refreshed: ${err.message}`;
    }
  }

  /**
   * Saves changes to the open order, then shows the updated order and its new history.
   * Failures are rethrown so the form that sent them can show them. When the failure means
   * the order changed elsewhere (deleted, completed or cancelled), the order is loaded again
   * first, so the panel shows it as it is now.
   *
   * @param {object} changes the fields to change, as PATCH /api/orders/:id accepts them
   * @param {{ describe?: (order: object) => string }} [options] wording for the announcement
   * @returns {Promise<object | null>} the updated order, or null when nothing was saved
   */
  async function save(changes, options) {
    const id = orderId.value;
    if (id === null) return null;
    saving.value = true;
    try {
      const updated = await ordersStore.saveOrder(id, changes, options);
      if (updated && orderId.value === id) {
        order.value = updated;
        await refreshActivity(id);
      }
      return updated;
    } catch (err) {
      if (STALE_ORDER_STATUSES.has(err.status) && orderId.value === id) {
        await load();
      }
      throw err;
    } finally {
      if (orderId.value === id) {
        saving.value = false;
      }
    }
  }

  return {
    orderId,
    order,
    activity,
    loading,
    loadError,
    activityError,
    saving,
    isOpen,
    open,
    close,
    reload: load,
    save,
  };
});
