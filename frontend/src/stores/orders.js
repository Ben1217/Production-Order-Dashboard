import { computed, ref } from 'vue';
import { defineStore } from 'pinia';
import * as ordersApi from '../api/ordersApi.js';
import { DEFAULT_PAGE_SIZE } from '../constants/pagination.js';
import { ORDER_STATUS_VALUES, findStatusOption } from '../constants/orderStatuses.js';
import { DUE_FILTER_ALL } from '../constants/dueFilters.js';
import { downloadFile } from '../utils/download.js';

/** How long to wait after the last keystroke before searching. */
export const SEARCH_DEBOUNCE_MS = 300;

/** HTTP statuses meaning the order changed on the server since the list was loaded. */
/** Replies meaning the order was deleted or closed elsewhere, so what is shown is out of date. */
export const STALE_ORDER_STATUSES = new Set([404, 409]);

function createDefaultFilters(pageSize = DEFAULT_PAGE_SIZE) {
  return {
    statuses: [],
    priority_tier: 'all',
    due: DUE_FILTER_ALL,
    search: '',
    sortBy: 'priority_score',
    sortDir: 'desc',
    page: 1,
    pageSize,
  };
}

/**
 * Keeps only known statuses, without duplicates, in lifecycle order.
 * @param {string[]} statuses
 * @returns {string[]}
 */
function normalizeStatuses(statuses) {
  const requested = Array.isArray(statuses) ? statuses : [];
  return ORDER_STATUS_VALUES.filter((status) => requested.includes(status));
}

const DEFAULT_SORT_DIR = {
  priority_score: 'desc',
  due_date: 'asc',
  created_at: 'desc',
  quantity: 'desc',
  order_number: 'asc',
};

function createEmptySummary() {
  return {
    total: 0,
    filteredTotal: 0,
    activeCount: 0,
    overdueCount: 0,
    dueSoonCount: 0,
    averagePriorityScore: 0,
    byStatus: {
      pending: 0,
      in_progress: 0,
      on_hold: 0,
      completed: 0,
      cancelled: 0,
    },
    attention: { count: 0, orders: [] },
    production: { plannedUnits: 0, completedUnits: 0, remainingUnits: 0, completionPercent: 0, byWorkstation: [] },
  };
}

function createEmptyPagination(pageSize = DEFAULT_PAGE_SIZE) {
  return { page: 1, pageSize, totalItems: 0, totalPages: 1 };
}

function statusLabel(status) {
  return findStatusOption(status)?.label ?? status;
}

export const useOrdersStore = defineStore('orders', () => {
  const orders = ref([]);
  const summary = ref(createEmptySummary());
  const pagination = ref(createEmptyPagination());
  const filters = ref(createDefaultFilters());
  const loading = ref(false);
  const submitting = ref(false);
  /** True while a CSV export is downloading. */
  const exporting = ref(false);
  const updatingIds = ref([]);
  /** Why the order list could not be loaded; null when the last load succeeded. */
  const loadError = ref(null);
  /** Why the last status change or delete failed; null when there is nothing to report. */
  const error = ref(null);
  /** Confirmation of the last successful change, for a polite status message. */
  const notice = ref(null);
  /** When the order list last loaded successfully (a Date); null before the first load. */
  const lastLoadedAt = ref(null);

  const hasActiveFilters = computed(
    () =>
      filters.value.statuses.length > 0 ||
      filters.value.priority_tier !== 'all' ||
      filters.value.due !== DUE_FILTER_ALL ||
      filters.value.search.trim() !== '',
  );

  function addUpdatingId(id) {
    if (!updatingIds.value.includes(id)) {
      updatingIds.value = [...updatingIds.value, id];
    }
  }

  function removeUpdatingId(id) {
    updatingIds.value = updatingIds.value.filter((item) => item !== id);
  }

  let searchTimer = null;

  function cancelPendingSearch() {
    if (searchTimer !== null) {
      clearTimeout(searchTimer);
      searchTimer = null;
    }
  }

  // Responses from superseded requests are dropped, so a slow older result
  // (e.g. a previous filter or page) never overwrites a newer one.
  let latestLoadId = 0;

  async function loadOrders() {
    // Any load uses the current filters, so it covers a search that is still waiting to run.
    cancelPendingSearch();
    latestLoadId += 1;
    const loadId = latestLoadId;
    const isLatestLoad = () => loadId === latestLoadId;

    loading.value = true;
    loadError.value = null;
    try {
      const result = await ordersApi.listOrders(filters.value);
      if (!isLatestLoad()) return;
      orders.value = result.orders;
      summary.value = result.summary;
      pagination.value = result.pagination;
      lastLoadedAt.value = new Date();
      // The server clamps a page past the end (e.g. after deleting the last row on it).
      if (result.pagination.page !== filters.value.page) {
        filters.value = { ...filters.value, page: result.pagination.page };
      }
    } catch (err) {
      if (!isLatestLoad()) return;
      loadError.value = err.message || 'Failed to load production orders.';
    } finally {
      if (isLatestLoad()) {
        loading.value = false;
      }
    }
  }

  // Bumped by reset(). An action that finishes after the session it started in has ended
  // (sign-out, expiry, or a new sign-in) must leave the next session's state alone.
  let sessionGeneration = 0;
  const isCurrentSession = (generation) => generation === sessionGeneration;

  /** Records a failed action and reloads the list when it is out of date. */
  async function handleActionFailure(err, fallbackMessage) {
    error.value = err.message || fallbackMessage;
    if (STALE_ORDER_STATUSES.has(err.status)) {
      await loadOrders();
    }
  }

  /**
   * Creates an order. Failures are rethrown so the form can show them beside its fields.
   *
   * @returns {Promise<object | null>} the created order, or null when the session ended
   *   before the reply arrived (the form it came from is gone, so there is nothing to show).
   */
  async function addOrder(payload) {
    const generation = sessionGeneration;
    submitting.value = true;
    try {
      const created = await ordersApi.createOrder(payload);
      if (!isCurrentSession(generation)) return null;
      notice.value = `Order ${created.order_number} created.`;
      await loadOrders();
      return created;
    } catch (err) {
      if (!isCurrentSession(generation)) return null;
      throw err;
    } finally {
      if (isCurrentSession(generation)) {
        submitting.value = false;
      }
    }
  }

  /**
   * Saves changes to an order (edited fields and/or produced units), announces them and
   * reloads the list. Failures are rethrown so the form can show them beside its fields.
   *
   * @param {number} id
   * @param {object} changes the fields to change, as PATCH /api/orders/:id accepts them
   * @param {{ describe?: (order: object) => string }} [options] wording for the announcement
   * @returns {Promise<object | null>} the updated order, or null when the session ended before
   *   the reply arrived.
   */
  async function saveOrder(id, changes, { describe = (order) => `Order ${order.order_number} updated.` } = {}) {
    const generation = sessionGeneration;
    try {
      const updated = await ordersApi.updateOrder(id, changes);
      if (!isCurrentSession(generation)) return null;
      notice.value = describe(updated);
      await loadOrders();
      return updated;
    } catch (err) {
      if (!isCurrentSession(generation)) return null;
      // The order changed elsewhere: show the list as it is now. The form that sent the
      // change shows the error, so no page-level message is set.
      if (STALE_ORDER_STATUSES.has(err.status)) {
        await loadOrders();
        if (!isCurrentSession(generation)) return null;
      }
      throw err;
    }
  }

  /**
   * Downloads every order matching the current filters and sort (all pages) as a CSV file.
   * @returns {Promise<boolean>} whether the file was downloaded.
   */
  async function exportCsv() {
    const generation = sessionGeneration;
    exporting.value = true;
    error.value = null;
    try {
      const { blob, filename } = await ordersApi.exportOrdersCsv(filters.value);
      if (!isCurrentSession(generation)) return false;
      downloadFile(blob, filename);
      notice.value = `Downloaded ${filename}.`;
      return true;
    } catch (err) {
      if (isCurrentSession(generation)) {
        error.value = err.message || 'The orders could not be exported.';
      }
      return false;
    } finally {
      if (isCurrentSession(generation)) {
        exporting.value = false;
      }
    }
  }

  /** @returns {Promise<boolean>} whether the status changed. */
  async function changeOrderStatus(id, nextStatus) {
    const generation = sessionGeneration;
    addUpdatingId(id);
    error.value = null;
    try {
      const updated = await ordersApi.updateOrderStatus(id, nextStatus);
      if (isCurrentSession(generation)) {
        notice.value = `Order ${updated.order_number} moved to ${statusLabel(updated.status)}.`;
        await loadOrders();
      }
      return true;
    } catch (err) {
      if (isCurrentSession(generation)) {
        await handleActionFailure(err, 'Failed to update order status.');
      }
      return false;
    } finally {
      if (isCurrentSession(generation)) {
        removeUpdatingId(id);
      }
    }
  }

  /** @returns {Promise<boolean>} whether the order was deleted. */
  async function removeOrder(id) {
    const generation = sessionGeneration;
    const orderNumber = orders.value.find((order) => order.id === id)?.order_number;
    addUpdatingId(id);
    error.value = null;
    try {
      await ordersApi.deleteOrder(id);
      if (isCurrentSession(generation)) {
        notice.value = orderNumber ? `Order ${orderNumber} deleted.` : 'Order deleted.';
        await loadOrders();
      }
      return true;
    } catch (err) {
      if (isCurrentSession(generation)) {
        await handleActionFailure(err, 'Failed to delete production order.');
      }
      return false;
    } finally {
      if (isCurrentSession(generation)) {
        removeUpdatingId(id);
      }
    }
  }

  /** Applies filter changes and reloads from the first page. */
  function applyFilters(changes) {
    filters.value = { ...filters.value, ...changes, page: 1 };
    return loadOrders();
  }

  function setFilter(key, value) {
    return applyFilters({ [key]: value });
  }

  function setStatuses(statuses) {
    return applyFilters({ statuses: normalizeStatuses(statuses) });
  }

  /** Updates the search text immediately and reloads once typing pauses. */
  function setSearch(value) {
    filters.value = { ...filters.value, search: value, page: 1 };
    cancelPendingSearch();
    searchTimer = setTimeout(() => {
      searchTimer = null;
      loadOrders();
    }, SEARCH_DEBOUNCE_MS);
  }

  function setSort(sortBy) {
    const isSameColumn = filters.value.sortBy === sortBy;
    const nextDir = isSameColumn
      ? filters.value.sortDir === 'desc'
        ? 'asc'
        : 'desc'
      : DEFAULT_SORT_DIR[sortBy] || 'desc';

    return applyFilters({ sortBy, sortDir: nextDir });
  }

  function setPage(page) {
    filters.value = { ...filters.value, page };
    return loadOrders();
  }

  function setPageSize(pageSize) {
    return applyFilters({ pageSize });
  }

  /** Clears filters and sorting; the page size is a viewing preference, so it is kept. */
  function resetFilters() {
    filters.value = createDefaultFilters(filters.value.pageSize);
    return loadOrders();
  }

  function clearError() {
    error.value = null;
  }

  function clearNotice() {
    notice.value = null;
  }

  /**
   * Forgets everything loaded for the current user (called whenever the session changes).
   * Requests still in flight are ignored when they finish, so nothing from the old session
   * reappears.
   */
  function reset() {
    cancelPendingSearch();
    sessionGeneration += 1;
    latestLoadId += 1;
    orders.value = [];
    summary.value = createEmptySummary();
    pagination.value = createEmptyPagination();
    filters.value = createDefaultFilters();
    loading.value = false;
    submitting.value = false;
    exporting.value = false;
    updatingIds.value = [];
    loadError.value = null;
    error.value = null;
    notice.value = null;
    lastLoadedAt.value = null;
  }

  return {
    reset,
    orders,
    summary,
    pagination,
    filters,
    loading,
    submitting,
    exporting,
    updatingIds,
    loadError,
    error,
    notice,
    lastLoadedAt,
    hasActiveFilters,
    loadOrders,
    addOrder,
    saveOrder,
    exportCsv,
    changeOrderStatus,
    removeOrder,
    setFilter,
    setStatuses,
    setSearch,
    setSort,
    setPage,
    setPageSize,
    resetFilters,
    clearError,
    clearNotice,
  };
});
