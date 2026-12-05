<script setup>
import { nextTick, onBeforeUnmount, ref, watch } from 'vue';
import { useAuthStore } from './stores/auth.js';
import { useOrderDetailStore } from './stores/orderDetail.js';
import { useOrdersStore } from './stores/orders.js';
import DashboardInsights from './components/DashboardInsights.vue';
import KpiSummary from './components/KpiSummary.vue';
import LoginForm from './components/LoginForm.vue';
import OrderDetailPanel from './components/OrderDetailPanel.vue';
import OrderForm from './components/OrderForm.vue';
import OrderTable from './components/OrderTable.vue';
import OrderToolbar from './components/OrderToolbar.vue';
import PaginationControls from './components/PaginationControls.vue';
import PriorityScoreHelp from './components/PriorityScoreHelp.vue';
import { formatTimeOfDay } from './utils/formatDate.js';

/** How long a success message stays on screen. */
const NOTICE_DURATION_MS = 5000;
/** Scroll to the list after a summary card is chosen only if it starts below this share of the screen. */
const RESULTS_OFFSCREEN_RATIO = 0.6;
const NEW_ORDER_PANEL_ID = 'new-order-panel';
const ORDERS_HEADING_ID = 'orders-heading';

const store = useOrdersStore();
const detail = useOrderDetailStore();
const showCreateForm = ref(false);
const orderFormRef = ref(null);
const resultsRef = ref(null);
const createError = ref(null);
const numberFormat = new Intl.NumberFormat('en-US');

function formatCount(value) {
  return numberFormat.format(value);
}

function ordersWord(count) {
  return count === 1 ? 'order' : 'orders';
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

function prefersReducedMotion() {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

/** After a summary card filters the list, make sure the list is in view. */
function bringResultsIntoView() {
  const results = resultsRef.value;
  // On a phone the list starts well below the cards; on a wide screen it is already visible.
  if (results && results.getBoundingClientRect().top > window.innerHeight * RESULTS_OFFSCREEN_RATIO) {
    results.scrollIntoView?.({ block: 'start', behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  }
}

/** A status card was chosen: filter the list by its statuses. */
function handleSummaryFilter(statuses) {
  store.setStatuses(statuses);
  bringResultsIntoView();
}

/** An overdue or due-soon card was chosen: filter the list by due date. */
function handleDueFilter(due) {
  store.setFilter('due', due);
  bringResultsIntoView();
}

/** Shows one order in the detail panel. Load failures are shown inside the panel. */
function openOrder(id) {
  detail.open(id);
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
    detail.close();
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

  <div v-else class="dashboard-shell" :class="{ 'dashboard-shell--error-shown': store.error }">
    <header class="topbar">
      <div class="topbar__titles">
        <h1 ref="headingRef" tabindex="-1">Production Order Dashboard</h1>
        <p class="subtitle">Track, prioritise and update production orders.</p>
      </div>
      <div class="topbar__side">
        <div class="topbar__actions">
          <button
            type="button"
            class="btn btn--primary"
            :aria-expanded="showCreateForm ? 'true' : 'false'"
            :aria-controls="NEW_ORDER_PANEL_ID"
            data-testid="toggle-new-order"
            @click="toggleCreateForm"
          >
            <svg v-if="!showCreateForm" class="btn__icon" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
              <path d="M10.75 4.75a.75.75 0 0 0-1.5 0v4.5h-4.5a.75.75 0 0 0 0 1.5h4.5v4.5a.75.75 0 0 0 1.5 0v-4.5h4.5a.75.75 0 0 0 0-1.5h-4.5v-4.5z" />
            </svg>
            {{ showCreateForm ? 'Hide new order form' : 'New order' }}
          </button>
          <button type="button" class="btn btn--secondary" :disabled="store.loading" @click="store.loadOrders()">
            <svg class="btn__icon" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
              <path
                fill-rule="evenodd"
                d="M15.31 11.42a5.5 5.5 0 0 1-9.2 2.47l-.85-.84h2.24a.75.75 0 0 0 0-1.5H3.53a.75.75 0 0 0-.75.75v3.97a.75.75 0 0 0 1.5 0v-2.23l.84.84a7 7 0 0 0 11.72-3.14.75.75 0 0 0-1.45-.4zM16.47 3.6a.75.75 0 0 0-.75.75v2.23l-.84-.84A7 7 0 0 0 3.16 8.88a.75.75 0 1 0 1.45.4 5.5 5.5 0 0 1 9.2-2.47l.85.84h-2.24a.75.75 0 1 0 0 1.5h3.96a.75.75 0 0 0 .75-.75V4.35a.75.75 0 0 0-.66-.74z"
                clip-rule="evenodd"
              />
            </svg>
            {{ store.loading ? 'Refreshing...' : 'Refresh' }}
          </button>
        </div>
        <p v-if="store.lastLoadedAt" class="last-updated" data-testid="last-updated">
          Last updated
          <time :datetime="store.lastLoadedAt.toISOString()">{{ formatTimeOfDay(store.lastLoadedAt) }}</time>
        </p>
        <div class="session-bar">
          <p class="signed-in-as">
            Signed in as <strong data-testid="signed-in-user">{{ auth.username }}</strong>
          </p>
          <button type="button" class="btn btn--link" data-testid="sign-out" @click="auth.logout()">
            Sign out
          </button>
        </div>
      </div>
    </header>

    <KpiSummary
      :summary="store.summary"
      :selected-statuses="store.filters.statuses"
      :selected-due="store.filters.due"
      @filter-statuses="handleSummaryFilter"
      @filter-due="handleDueFilter"
    />

    <OrderForm
      v-show="showCreateForm"
      :id="NEW_ORDER_PANEL_ID"
      ref="orderFormRef"
      :submitting="store.submitting"
      :server-error="createError"
      @create="handleCreateOrder"
    />

    <DashboardInsights :summary="store.summary" @open-order="openOrder" />

    <section ref="resultsRef" class="results" :aria-labelledby="ORDERS_HEADING_ID">
      <h2 :id="ORDERS_HEADING_ID" class="section-title">Production orders</h2>

      <OrderToolbar
        :search="store.filters.search"
        :statuses="store.filters.statuses"
        :status-counts="store.summary.byStatus"
        :priority-tier="store.filters.priority_tier"
        :due="store.filters.due"
        @search="store.setSearch($event)"
        @statuses="store.setStatuses($event)"
        @priority-tier="store.setFilter('priority_tier', $event)"
        @due="store.setFilter('due', $event)"
      />

      <div class="results-summary">
        <p class="results-count" aria-live="polite" data-testid="results-count">
          <template v-if="store.hasActiveFilters">
            <strong>{{ formatCount(store.summary.filteredTotal) }}</strong> of
            {{ formatCount(store.summary.total) }} {{ ordersWord(store.summary.total) }} match your filters
          </template>
          <template v-else>
            <strong>{{ formatCount(store.summary.total) }}</strong> {{ ordersWord(store.summary.total) }}
          </template>
        </p>
        <button
          v-if="store.hasActiveFilters"
          type="button"
          class="btn btn--link"
          data-testid="reset-filters"
          @click="store.resetFilters()"
        >
          Reset filters
        </button>
        <!-- Exports every order that matches the search and filters, not only this page. -->
        <button
          type="button"
          class="btn btn--sm btn--secondary results-export"
          :disabled="store.exporting"
          data-testid="export-csv"
          @click="store.exportCsv()"
        >
          <svg class="btn__icon" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
            <path
              d="M10.75 2.75a.75.75 0 0 0-1.5 0v8.614L6.295 8.235a.75.75 0 1 0-1.09 1.03l4.25 4.5a.75.75 0 0 0 1.09 0l4.25-4.5a.75.75 0 0 0-1.09-1.03l-2.955 3.129V2.75z"
            />
            <path
              d="M3.5 12.75a.75.75 0 0 0-1.5 0v2.5A2.75 2.75 0 0 0 4.75 18h10.5A2.75 2.75 0 0 0 18 15.25v-2.5a.75.75 0 0 0-1.5 0v2.5c0 .69-.56 1.25-1.25 1.25H4.75c-.69 0-1.25-.56-1.25-1.25v-2.5z"
            />
          </svg>
          {{ store.exporting ? 'Exporting...' : 'Export CSV' }}
        </button>
        <PriorityScoreHelp class="results-help" />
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
        <button type="button" class="btn btn--sm btn--secondary" @click="store.loadOrders()">Retry</button>
      </div>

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
        @open-order="openOrder"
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

    <!-- A modal panel; it is shown only while an order is open. -->
    <OrderDetailPanel v-if="detail.isOpen" />

    <!-- Messages sit at the bottom of the screen, so they are seen wherever the page is scrolled. -->
    <div class="toast-stack">
      <div v-if="store.error" class="toast toast--error message-banner message-banner--error" role="alert">
        <svg class="toast__icon" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
          <path
            fill-rule="evenodd"
            d="M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0zm-8-5a.75.75 0 0 1 .75.75v4.5a.75.75 0 0 1-1.5 0v-4.5A.75.75 0 0 1 10 5zm0 10a1 1 0 1 0 0-2 1 1 0 0 0 0 2z"
            clip-rule="evenodd"
          />
        </svg>
        <span class="toast__text">{{ store.error }}</span>
        <button type="button" class="btn btn--sm btn--secondary" @click="store.clearError()">Dismiss</button>
      </div>
      <div class="toast-region" role="status" aria-live="polite">
        <p v-if="store.notice" class="toast toast--success" data-testid="notice">
          <svg class="toast__icon" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
            <path
              fill-rule="evenodd"
              d="M10 18a8 8 0 1 0 0-16 8 8 0 0 0 0 16zm3.86-9.81a.75.75 0 0 0-1.22-.88l-3.24 4.53-1.62-1.63a.75.75 0 0 0-1.06 1.06l2.25 2.25a.75.75 0 0 0 1.14-.1l3.75-5.25z"
              clip-rule="evenodd"
            />
          </svg>
          <span class="toast__text">{{ store.notice }}</span>
        </p>
      </div>
    </div>
  </div>
</template>

<style scoped>
.dashboard-shell {
  max-width: 1320px;
  margin: 0 auto;
  padding: var(--space-6);
  display: flex;
  flex-direction: column;
  gap: var(--space-6);
}

/* ---- Header ---- */
.topbar {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: var(--space-4);
  flex-wrap: wrap;
}

.topbar h1 {
  margin: 0;
  font-size: var(--text-xl);
  line-height: var(--leading-tight);
  letter-spacing: -0.01em;
}

/* Focused by script after sign-in only; it is not a control, so no focus ring. */
.topbar h1:focus {
  outline: none;
}

.subtitle {
  margin: var(--space-1) 0 0;
  color: var(--color-text-secondary);
}

.topbar__side {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: var(--space-1);
}

.topbar__actions {
  display: flex;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.last-updated,
.session-bar {
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
}

.last-updated {
  margin: var(--space-1) 0 0;
}

.session-bar {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.signed-in-as {
  margin: 0;
}

.signed-in-as strong {
  color: var(--color-text);
}

@media (max-width: 640px) {
  .dashboard-shell {
    padding: var(--space-4);
    gap: var(--space-5);
  }

  .topbar__side {
    align-items: flex-start;
  }
}

/* ---- Orders ---- */
.results {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  scroll-margin-top: var(--space-4);
}

.results-summary {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-1) var(--space-3);
  min-height: var(--control-height-sm);
}

.results-count {
  margin: 0;
  color: var(--color-text-secondary);
}

.results-count strong {
  color: var(--color-text);
  font-variant-numeric: tabular-nums;
}

/* The export button and the priority help sit together at the right end of the row. */
.results-export {
  margin-left: auto;
}

/* Opened, the explanation takes the full width under the count. */
.results-help[open] {
  flex-basis: 100%;
}

.message-banner {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-4);
  padding: var(--space-3) var(--space-4);
  border-radius: var(--radius-md);
  font-size: var(--text-sm);
}

.message-banner--error {
  background-color: var(--color-danger-soft);
  color: var(--color-danger-hover);
  border: 1px solid var(--color-danger-border);
}

/* ---- Messages ---- */
.toast-stack {
  position: fixed;
  right: var(--space-5);
  bottom: var(--space-5);
  z-index: 50;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: var(--space-2);
  max-width: min(28rem, calc(100vw - 2 * var(--space-5)));
}

.toast {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  margin: 0;
  padding: var(--space-3) var(--space-4);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-overlay);
  font-size: var(--text-sm);
  font-weight: 600;
}

.toast__icon {
  width: 1.25rem;
  height: 1.25rem;
  flex-shrink: 0;
}

.toast__text {
  flex: 1;
}

.toast--success {
  background-color: var(--color-success-hover);
  color: var(--color-text-on-action);
}

/* An error stays until dismissed, so while one shows, the end of the page gets room to
   scroll the last controls (the pagination) out from under it. */
.dashboard-shell--error-shown {
  padding-bottom: 8rem;
}

/* While any message shows, a control reached with the keyboard is scrolled clear of it,
   not left hidden underneath (WCAG 2.4.11). */
:global(html:has(.toast-stack .toast)) {
  scroll-padding-bottom: 8rem;
}

@media (max-width: 640px) {
  .toast-stack {
    right: var(--space-4);
    bottom: var(--space-4);
    left: var(--space-4);
    max-width: none;
    align-items: stretch;
  }
}
</style>
