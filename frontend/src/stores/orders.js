import { computed, ref } from 'vue';
import { defineStore } from 'pinia';
import * as ordersApi from '../api/ordersApi.js';

const DEFAULT_FILTERS = {
  status: 'all',
  priority_tier: 'all',
  search: '',
  sortBy: 'priority_score',
  sortDir: 'desc',
};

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
    averagePriorityScore: 0,
    byStatus: {
      pending: 0,
      in_progress: 0,
      on_hold: 0,
      completed: 0,
      cancelled: 0,
    },
  };
}

export const useOrdersStore = defineStore('orders', () => {
  const orders = ref([]);
  const summary = ref(createEmptySummary());
  const filters = ref({ ...DEFAULT_FILTERS });
  const loading = ref(false);
  const submitting = ref(false);
  const updatingIds = ref([]);
  const error = ref(null);

  const hasActiveFilters = computed(
    () =>
      filters.value.status !== 'all' ||
      filters.value.priority_tier !== 'all' ||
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

  async function loadOrders() {
    loading.value = true;
    error.value = null;
    try {
      const result = await ordersApi.listOrders(filters.value);
      orders.value = result.orders;
      summary.value = result.summary;
    } catch (err) {
      error.value = err.message || 'Failed to load production orders.';
    } finally {
      loading.value = false;
    }
  }

  async function addOrder(payload) {
    submitting.value = true;
    error.value = null;
    try {
      const created = await ordersApi.createOrder(payload);
      await loadOrders();
      return created;
    } catch (err) {
      error.value = err.message || 'Failed to create production order.';
      throw err;
    } finally {
      submitting.value = false;
    }
  }

  async function changeOrderStatus(id, nextStatus) {
    addUpdatingId(id);
    error.value = null;
    try {
      const updated = await ordersApi.transitionOrderStatus(id, nextStatus);
      await loadOrders();
      return updated;
    } catch (err) {
      error.value = err.message || 'Failed to update order status.';
      throw err;
    } finally {
      removeUpdatingId(id);
    }
  }

  async function removeOrder(id) {
    addUpdatingId(id);
    error.value = null;
    try {
      await ordersApi.deleteOrder(id);
      await loadOrders();
    } catch (err) {
      error.value = err.message || 'Failed to delete production order.';
      throw err;
    } finally {
      removeUpdatingId(id);
    }
  }

  async function setFilter(key, value) {
    filters.value = {
      ...filters.value,
      [key]: value,
    };
    await loadOrders();
  }

  async function setSort(sortBy) {
    const isSameColumn = filters.value.sortBy === sortBy;
    const nextDir = isSameColumn
      ? filters.value.sortDir === 'desc'
        ? 'asc'
        : 'desc'
      : DEFAULT_SORT_DIR[sortBy] || 'desc';

    filters.value = {
      ...filters.value,
      sortBy,
      sortDir: nextDir,
    };
    await loadOrders();
  }

  async function resetFilters() {
    filters.value = { ...DEFAULT_FILTERS };
    await loadOrders();
  }

  function clearError() {
    error.value = null;
  }

  return {
    orders,
    summary,
    filters,
    loading,
    submitting,
    updatingIds,
    error,
    hasActiveFilters,
    loadOrders,
    addOrder,
    changeOrderStatus,
    removeOrder,
    setFilter,
    setSort,
    resetFilters,
    clearError,
  };
});
