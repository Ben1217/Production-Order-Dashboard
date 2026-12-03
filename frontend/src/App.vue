<script setup>
import { nextTick, onBeforeUnmount, ref, watch } from 'vue';
import { useAuthStore } from './stores/auth.js';
import { useOrdersStore } from './stores/orders.js';
import LoginForm from './components/LoginForm.vue';
import OrderForm from './components/OrderForm.vue';
import OrderTable from './components/OrderTable.vue';
import PaginationControls from './components/PaginationControls.vue';
import PriorityScoreHelp from './components/PriorityScoreHelp.vue';
import StatusFilter from './components/StatusFilter.vue';
import { PRIORITY_TIER_OPTIONS } from './constants/priorityTiers.js';

/** How long a success message stays on screen. */
const NOTICE_DURATION_MS = 5000;
const NEW_ORDER_PANEL_ID = 'new-order-panel';

const store = useOrdersStore();
const showCreateForm = ref(false);
const orderFormRef = ref(null);
const resultsRef = ref(null);
const createError = ref(null);
const numberFormat = new Intl.NumberFormat('en-US');

function formatCount(value) {
  return numberFormat.format(value);
}

async function toggleCreateForm() {
  showCreateForm.value = !showCreateForm.value;
  if (showCreateForm.value) {
    await nextTick();
    orderFormRef.value?.focusFirstField();
  }
}

async function handleCreateOrder(payload) {
  createError.value = null;
  try {
    const created = await store.addOrder(payload);
    // null: the session ended before the reply, so this form is not the one that sent it.
    if (created) {
      orderFormRef.value?.reset();
    }
  } catch (err) {
    // Shown beside the form fields by OrderForm.
    createError.value = err;
  }
}

async function handlePageChange(page) {
  await store.setPage(page);
  // Pagination sits below the table; bring the top of the new page back into view.
  const results = resultsRef.value;
  if (results && results.getBoundingClientRect().top < 0) {
    results.scrollIntoView({ block: 'start' });
  }
}

let noticeTimer = null;

watch(
  () => store.notice,
  (notice) => {
    clearTimeout(noticeTimer);
    if (notice) {
      noticeTimer = setTimeout(() => store.clearNotice(), NOTICE_DURATION_MS);
    }
  },
);

const auth = useAuthStore();
const headingRef = ref(null);

async function handleSignIn(credentials) {
  const signedIn = await auth.login(credentials);
  if (signedIn) {
    // The sign-in form is gone; start keyboard and screen-reader users at the dashboard title.
    await nextTick();
    headingRef.value?.focus();
  }
}

// Orders load when a session starts. Whenever the session changes (sign-in, sign-out,
// expiry, or a token the API rejects), everything loaded for the previous one is forgotten.
watch(
  () => auth.isAuthenticated,
  (signedIn) => {
    showCreateForm.value = false;
    createError.value = null;
    store.reset();
    if (signedIn) {
      store.loadOrders();
    }
  },
  { immediate: true },
);

onBeforeUnmount(() => {
  clearTimeout(noticeTimer);
});
</script>

<template>
  <LoginForm
    v-if="!auth.isAuthenticated"
    :submitting="auth.signingIn"
    :error="auth.loginError"
    :notice="auth.sessionNotice"
    @submit="handleSignIn"
  />

  <div v-else class="dashboard-shell">
    <header class="topbar">
      <div>
        <h1 ref="headingRef" tabindex="-1">Production Order Dashboard</h1>
        <p class="subtitle">Shop-floor scheduling, priority scoring, and order status tracking</p>
      </div>
      <div class="topbar-side">
        <div class="topbar-actions">
          <button
            type="button"
            class="btn-primary"
            :aria-expanded="showCreateForm ? 'true' : 'false'"
            :aria-controls="NEW_ORDER_PANEL_ID"
            data-testid="toggle-new-order"
            @click="toggleCreateForm"
          >
            {{ showCreateForm ? 'Hide new order form' : '+ New order' }}
          </button>
          <button type="button" class="btn-outline" :disabled="store.loading" @click="store.loadOrders()">
            {{ store.loading ? 'Refreshing...' : 'Refresh' }}
          </button>
        </div>
        <div class="session-bar">
          <p class="signed-in-as">
            Signed in as <strong data-testid="signed-in-user">{{ auth.username }}</strong>
          </p>
          <button type="button" class="btn-link" data-testid="sign-out" @click="auth.logout()">
            Sign out
          </button>
        </div>
      </div>
    </header>

    <section class="kpi-grid" aria-label="Production summary">
      <article class="kpi-card">
        <span class="kpi-label">Active Orders</span>
        <strong class="kpi-value">{{ formatCount(store.summary.activeCount) }}</strong>
      </article>
      <article class="kpi-card">
        <span class="kpi-label">In Progress</span>
        <strong class="kpi-value kpi-value--cyan">{{ formatCount(store.summary.byStatus.in_progress) }}</strong>
      </article>
      <article class="kpi-card">
        <span class="kpi-label">Pending Queue</span>
        <strong class="kpi-value kpi-value--indigo">{{ formatCount(store.summary.byStatus.pending) }}</strong>
      </article>
      <article class="kpi-card">
        <span class="kpi-label">Overdue</span>
        <strong class="kpi-value" :class="{ 'kpi-value--danger': store.summary.overdueCount > 0 }">
          {{ formatCount(store.summary.overdueCount) }}
        </strong>
      </article>
      <article class="kpi-card">
        <span class="kpi-label">Avg Priority Score</span>
        <strong class="kpi-value">{{ store.summary.averagePriorityScore }}</strong>
      </article>
    </section>

    <div v-if="store.error" class="message-banner message-banner--error" role="alert">
      <span>{{ store.error }}</span>
      <button type="button" class="banner-btn" @click="store.clearError()">Dismiss</button>
    </div>

    <OrderForm
      v-show="showCreateForm"
      :id="NEW_ORDER_PANEL_ID"
      ref="orderFormRef"
      :submitting="store.submitting"
      :server-error="createError"
      @create="handleCreateOrder"
    />

    <section ref="resultsRef" class="results" aria-label="Production orders">
      <div class="toolbar">
        <div class="toolbar-group">
          <input
            :value="store.filters.search"
            type="search"
            class="search-input"
            aria-label="Search orders"
            placeholder="Search order ID, product, SKU, or workstation"
            @input="store.setSearch($event.target.value)"
          />

          <StatusFilter
            :selected="store.filters.statuses"
            :counts="store.summary.byStatus"
            @change="store.setStatuses($event)"
          />

          <select
            :value="store.filters.priority_tier"
            aria-label="Filter by priority tier"
            @change="store.setFilter('priority_tier', $event.target.value)"
          >
            <option value="all">All priorities</option>
            <option v-for="tier in PRIORITY_TIER_OPTIONS" :key="tier.value" :value="tier.value">
              {{ tier.label }}
            </option>
          </select>

          <button
            v-if="store.hasActiveFilters"
            type="button"
            class="btn-link"
            @click="store.resetFilters()"
          >
            Reset filters
          </button>
        </div>

        <p class="toolbar-meta" aria-live="polite">
          <template v-if="store.hasActiveFilters">
            {{ formatCount(store.summary.filteredTotal) }} of
            {{ formatCount(store.summary.total) }} {{ store.summary.total === 1 ? 'order' : 'orders' }} match
          </template>
          <template v-else>
            {{ formatCount(store.summary.total) }} {{ store.summary.total === 1 ? 'order' : 'orders' }}
          </template>
        </p>
      </div>

      <div
        v-if="store.loadError && store.orders.length > 0"
        class="message-banner message-banner--error"
        role="alert"
      >
        <span>
          The order list could not be refreshed: {{ store.loadError }} Showing the last loaded
          results.
        </span>
        <button type="button" class="banner-btn" @click="store.loadOrders()">Retry</button>
      </div>

      <PriorityScoreHelp />

      <OrderTable
        :orders="store.orders"
        :loading="store.loading"
        :updating-ids="store.updatingIds"
        :sort-by="store.filters.sortBy"
        :sort-dir="store.filters.sortDir"
        :load-error="store.loadError"
        :has-active-filters="store.hasActiveFilters"
        @transition-status="store.changeOrderStatus($event.id, $event.status)"
        @delete-order="store.removeOrder($event)"
        @sort-change="store.setSort($event)"
        @retry="store.loadOrders()"
        @reset-filters="store.resetFilters()"
      />

      <PaginationControls
        :page="store.pagination.page"
        :page-size="store.pagination.pageSize"
        :total-items="store.pagination.totalItems"
        :total-pages="store.pagination.totalPages"
        :disabled="store.loading"
        @page-change="handlePageChange"
        @page-size-change="store.setPageSize($event)"
      />
    </section>

    <div class="toast-region" role="status" aria-live="polite">
      <p v-if="store.notice" class="toast" data-testid="notice">{{ store.notice }}</p>
    </div>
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
  color: #475569;
  font-size: 0.92rem;
}

/* Focused by script after sign-in only; it is not a control, so no focus ring. */
.topbar h1:focus {
  outline: none;
}

.topbar-side {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 0.45rem;
}

.topbar-actions {
  display: flex;
  gap: 0.6rem;
  flex-wrap: wrap;
}

.session-bar {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.84rem;
  color: #475569;
}

.signed-in-as {
  margin: 0;
}

.session-bar .btn-link {
  padding: 0;
}

@media (max-width: 640px) {
  .topbar-side {
    align-items: flex-start;
  }
}

.btn-primary,
.btn-outline {
  border-radius: 8px;
  padding: 0.5rem 0.9rem;
  font-size: 0.85rem;
  font-weight: 600;
  cursor: pointer;
}

.btn-primary {
  background: #0f172a;
  color: #ffffff;
  border: 1px solid #0f172a;
}

.btn-primary:hover {
  background: #1e293b;
}

.btn-outline {
  background: #ffffff;
  color: #0f172a;
  border: 1px solid #cbd5e1;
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
  /* Two cards per row on a phone instead of one long column. */
  grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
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

.message-banner {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 1rem;
  border-radius: 10px;
  padding: 0.75rem 1rem;
  font-size: 0.9rem;
}

.message-banner--error {
  background: #fef2f2;
  color: #991b1b;
  border: 1px solid #fecaca;
}

.banner-btn {
  flex-shrink: 0;
  background: #ffffff;
  border: 1px solid #fca5a5;
  color: #991b1b;
  border-radius: 6px;
  padding: 0.28rem 0.65rem;
  font-size: 0.8rem;
  font-weight: 600;
  cursor: pointer;
}

.results {
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
  scroll-margin-top: 1rem;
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
  min-width: min(260px, 100%);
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
  color: #0369a1;
  font-weight: 600;
  font-size: 0.85rem;
  cursor: pointer;
}

.btn-link:hover {
  text-decoration: underline;
}

.toolbar-meta {
  margin: 0;
  font-size: 0.84rem;
  color: #475569;
  white-space: nowrap;
}

.toast-region {
  position: fixed;
  right: 1.25rem;
  bottom: 1.25rem;
  z-index: 50;
  max-width: min(420px, calc(100vw - 2.5rem));
}

.toast {
  margin: 0;
  padding: 0.75rem 1rem;
  border-radius: 10px;
  background: #065f46;
  color: #ffffff;
  font-size: 0.9rem;
  font-weight: 600;
  box-shadow: 0 8px 24px rgba(15, 23, 42, 0.18);
}
</style>
