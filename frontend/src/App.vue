<script setup>
import { onMounted, ref } from 'vue';
import { useOrdersStore } from './stores/orders.js';
import OrderForm from './components/OrderForm.vue';
import OrderTable from './components/OrderTable.vue';

const store = useOrdersStore();
const showCreateForm = ref(true);

onMounted(() => {
  store.loadOrders();
});

async function handleCreateOrder(payload, resetCallback) {
  try {
    await store.addOrder(payload);
    resetCallback?.();
  } catch {
    // Error banner state is managed in store.error
  }
}

async function handleTransitionStatus({ id, status }) {
  try {
    await store.changeOrderStatus(id, status);
  } catch {
    // Error banner state is managed in store.error
  }
}

async function handleDeleteOrder(id) {
  try {
    await store.removeOrder(id);
  } catch {
    // Error banner state is managed in store.error
  }
}
</script>

<template>
  <div class="dashboard-shell">
    <header class="topbar">
      <div>
        <h1>Production Order Dashboard</h1>
        <p class="subtitle">Shop-floor scheduling, priority scoring, and live order transitions</p>
      </div>
      <div class="topbar-actions">
        <button type="button" class="btn-outline" @click="showCreateForm = !showCreateForm">
          {{ showCreateForm ? 'Hide New Order Form' : '+ New Order' }}
        </button>
        <button type="button" class="btn-outline" :disabled="store.loading" @click="store.loadOrders()">
          {{ store.loading ? 'Refreshing...' : 'Refresh' }}
        </button>
      </div>
    </header>

    <section class="kpi-grid" aria-label="Production summary">
      <article class="kpi-card">
        <span class="kpi-label">Active Orders</span>
        <strong class="kpi-value">{{ store.summary.activeCount }}</strong>
      </article>
      <article class="kpi-card">
        <span class="kpi-label">In Progress</span>
        <strong class="kpi-value kpi-value--cyan">{{ store.summary.byStatus.in_progress }}</strong>
      </article>
      <article class="kpi-card">
        <span class="kpi-label">Pending Queue</span>
        <strong class="kpi-value kpi-value--indigo">{{ store.summary.byStatus.pending }}</strong>
      </article>
      <article class="kpi-card">
        <span class="kpi-label">Overdue</span>
        <strong class="kpi-value" :class="{ 'kpi-value--danger': store.summary.overdueCount > 0 }">
          {{ store.summary.overdueCount }}
        </strong>
      </article>
      <article class="kpi-card">
        <span class="kpi-label">Avg Priority Score</span>
        <strong class="kpi-value">{{ store.summary.averagePriorityScore }}</strong>
      </article>
    </section>

    <div v-if="store.error" class="error-banner" role="alert">
      <span>{{ store.error }}</span>
      <button type="button" class="dismiss-btn" @click="store.clearError()">Dismiss</button>
    </div>

    <OrderForm v-if="showCreateForm" :submitting="store.submitting" @create="handleCreateOrder" />

    <section class="toolbar" aria-label="Order filters">
      <div class="toolbar-group">
        <input
          :value="store.filters.search"
          type="search"
          class="search-input"
          placeholder="Search order #, product, SKU, or workstation..."
          @input="store.setFilter('search', $event.target.value)"
        />

        <select
          :value="store.filters.status"
          aria-label="Filter by status"
          @change="store.setFilter('status', $event.target.value)"
        >
          <option value="all">All Statuses</option>
          <option value="pending">Pending</option>
          <option value="in_progress">In Progress</option>
          <option value="on_hold">On Hold</option>
          <option value="completed">Completed</option>
          <option value="cancelled">Cancelled</option>
        </select>

        <select
          :value="store.filters.priority_tier"
          aria-label="Filter by priority tier"
          @change="store.setFilter('priority_tier', $event.target.value)"
        >
          <option value="all">All Priorities</option>
          <option value="urgent">Urgent</option>
          <option value="high">High</option>
          <option value="normal">Normal</option>
          <option value="low">Low</option>
        </select>

        <button
          v-if="store.hasActiveFilters"
          type="button"
          class="btn-link"
          @click="store.resetFilters()"
        >
          Reset Filters
        </button>
      </div>

      <div class="toolbar-meta">
        Showing {{ store.orders.length }} of {{ store.summary.total }} orders
      </div>
    </section>

    <OrderTable
      :orders="store.orders"
      :loading="store.loading"
      :updating-ids="store.updatingIds"
      :sort-by="store.filters.sortBy"
      :sort-dir="store.filters.sortDir"
      @transition-status="handleTransitionStatus"
      @delete-order="handleDeleteOrder"
      @sort-change="store.setSort($event)"
    />
  </div>
</template>

<style>
*,
*::before,
*::after {
  box-sizing: border-box;
}

body {
  margin: 0;
  font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  background-color: #f1f5f9;
  color: #0f172a;
}
</style>

<style scoped>
.dashboard-shell {
  max-width: 1320px;
  margin: 0 auto;
  padding: 1.5rem;
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
}

.topbar {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 1rem;
  flex-wrap: wrap;
}

.topbar h1 {
  margin: 0;
  font-size: 1.6rem;
  letter-spacing: -0.02em;
}

.subtitle {
  margin: 0.25rem 0 0;
  color: #64748b;
  font-size: 0.92rem;
}

.topbar-actions {
  display: flex;
  gap: 0.6rem;
}

.btn-outline {
  background: #ffffff;
  color: #0f172a;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  padding: 0.5rem 0.9rem;
  font-size: 0.85rem;
  font-weight: 600;
  cursor: pointer;
}

.btn-outline:hover:not(:disabled) {
  background: #f8fafc;
}

.btn-outline:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.kpi-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
  gap: 0.9rem;
}

.kpi-card {
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  padding: 0.95rem 1.1rem;
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.kpi-label {
  font-size: 0.76rem;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: #64748b;
  font-weight: 700;
}

.kpi-value {
  font-size: 1.55rem;
  font-variant-numeric: tabular-nums;
  color: #0f172a;
}

.kpi-value--cyan {
  color: #0e7490;
}

.kpi-value--indigo {
  color: #3730a3;
}

.kpi-value--danger {
  color: #dc2626;
}

.error-banner {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 1rem;
  background: #fef2f2;
  color: #991b1b;
  border: 1px solid #fecaca;
  border-radius: 10px;
  padding: 0.75rem 1rem;
  font-size: 0.9rem;
}

.dismiss-btn {
  background: #ffffff;
  border: 1px solid #fca5a5;
  color: #991b1b;
  border-radius: 6px;
  padding: 0.28rem 0.65rem;
  font-size: 0.8rem;
  font-weight: 600;
  cursor: pointer;
}

.toolbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.8rem;
  flex-wrap: wrap;
}

.toolbar-group {
  display: flex;
  gap: 0.6rem;
  flex-wrap: wrap;
  flex: 1;
}

.search-input {
  min-width: 260px;
  flex: 1;
  max-width: 380px;
}

.toolbar-group input,
.toolbar-group select {
  padding: 0.48rem 0.7rem;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  background: #ffffff;
  font-size: 0.86rem;
  color: #0f172a;
}

.btn-link {
  background: none;
  border: none;
  color: #0284c7;
  font-weight: 600;
  font-size: 0.85rem;
  cursor: pointer;
}

.toolbar-meta {
  font-size: 0.84rem;
  color: #64748b;
  white-space: nowrap;
}
</style>
