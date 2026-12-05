<script setup>
import { computed, onBeforeUnmount, shallowRef, useId } from 'vue';
import ConfirmDialog from './ConfirmDialog.vue';
import ProgressBar from './ProgressBar.vue';
import StatusBadge from './StatusBadge.vue';
import StatusToggleButton from './StatusToggleButton.vue';
import { UNRANKED_BAND, priorityBandLabel } from '../constants/priorityBands.js';
import { PRIORITY_TIER_OPTIONS } from '../constants/priorityTiers.js';
import { formatDisplayDate, formatDueHint } from '../utils/formatDate.js';

function tierLabel(tier) {
  return PRIORITY_TIER_OPTIONS.find((option) => option.value === tier)?.label ?? tier;
}

const props = defineProps({
  orders: {
    type: Array,
    required: true,
  },
  loading: {
    type: Boolean,
    default: false,
  },
  updatingIds: {
    type: Array,
    default: () => [],
  },
  sortBy: {
    type: String,
    default: 'priority_score',
  },
  sortDir: {
    type: String,
    default: 'desc',
  },
  /** Why the list failed to load; shown instead of the table when there is nothing to show. */
  loadError: {
    type: String,
    default: null,
  },
  /** Lets the empty state tell "nothing matches" apart from "no orders yet". */
  hasActiveFilters: {
    type: Boolean,
    default: false,
  },
});

const emit = defineEmits(['transition-status', 'delete-order', 'sort-change', 'retry', 'reset-filters', 'open-order']);

/** Placeholder rows shown while the first page loads. */
const SKELETON_ROW_COUNT = 5;

const SORT_COLUMN_NAMES = {
  order_number: 'order ID',
  quantity: 'quantity',
  priority_score: 'priority score',
  due_date: 'due date',
};

/**
 * The sortable columns, for the card layout where the column headers are hidden.
 * Each direction is named in plain words.
 */
const SORT_OPTIONS = [
  { value: 'priority_score', label: 'Priority', asc: 'Lowest first', desc: 'Highest first' },
  { value: 'due_date', label: 'Due date', asc: 'Earliest first', desc: 'Latest first' },
  { value: 'order_number', label: 'Order ID', asc: 'A to Z', desc: 'Z to A' },
  { value: 'quantity', label: 'Quantity', asc: 'Smallest first', desc: 'Largest first' },
];

const sortSelectId = useId();

const sortDescription = computed(() => {
  const column = SORT_COLUMN_NAMES[props.sortBy] ?? props.sortBy;
  return `sorted by ${column}, ${props.sortDir === 'asc' ? 'ascending' : 'descending'}`;
});

const sortDirectionLabel = computed(() => {
  const option = SORT_OPTIONS.find((item) => item.value === props.sortBy);
  const direction = props.sortDir === 'asc' ? 'asc' : 'desc';
  return option?.[direction] ?? (direction === 'asc' ? 'Ascending' : 'Descending');
});

function isRowUpdating(id) {
  return props.updatingIds.includes(id);
}

function isRanked(order) {
  return order.priority_band !== UNRANKED_BAND.value;
}

function isSortedBy(column) {
  return props.sortBy === column;
}

function ariaSort(column) {
  if (!isSortedBy(column)) return undefined;
  return props.sortDir === 'asc' ? 'ascending' : 'descending';
}

function sortIndicator(column) {
  if (!isSortedBy(column)) return '↕';
  return props.sortDir === 'asc' ? '▲' : '▼';
}

function handleTransition(payload) {
  emit('transition-status', payload);
}

// ---- Confirmation for destructive actions ----

/** The question waiting in the confirmation dialog, with the function that answers it. */
const pendingConfirmation = shallowRef(null);

/** @returns {Promise<boolean>} whether the user confirmed */
function askToConfirm(question) {
  // Only one question at a time; a newer one counts as "no" to the older.
  pendingConfirmation.value?.resolve(false);
  return new Promise((resolve) => {
    pendingConfirmation.value = { ...question, resolve };
  });
}

function answerConfirmation(confirmed) {
  const pending = pendingConfirmation.value;
  if (!pending) return;
  pendingConfirmation.value = null;
  pending.resolve(confirmed);
}

async function confirmCancel(order) {
  const confirmed = await askToConfirm({
    title: `Cancel order ${order.order_number}?`,
    message: 'A cancelled order cannot be reopened.',
    confirmLabel: 'Cancel order',
    cancelLabel: 'Keep order',
  });
  if (confirmed) {
    emit('transition-status', { id: order.id, status: 'cancelled' });
  }
}

async function confirmDelete(order) {
  const confirmed = await askToConfirm({
    title: `Delete order ${order.order_number}?`,
    message: 'This cannot be undone.',
    confirmLabel: 'Delete order',
    cancelLabel: 'Keep order',
  });
  if (confirmed) {
    emit('delete-order', order.id);
  }
}

onBeforeUnmount(() => {
  answerConfirmation(false);
});
</script>

<template>
  <div
    class="table-card"
    :class="{
      'table-card--busy': loading && orders.length > 0,
      'table-card--rows': orders.length > 0,
    }"
    :aria-busy="loading ? 'true' : 'false'"
  >
    <div
      v-if="loadError && orders.length === 0"
      class="table-state"
      role="alert"
      data-testid="orders-load-error"
    >
      <p class="table-state__title">Production orders could not be loaded.</p>
      <p class="table-state__detail">{{ loadError }}</p>
      <button type="button" class="btn btn--secondary" @click="emit('retry')">Try again</button>
    </div>

    <div
      v-else-if="loading && orders.length === 0"
      class="table-state table-state--loading"
      role="status"
      data-testid="loading-orders"
    >
      <span class="sr-only">Loading production orders...</span>
      <div class="skeleton" aria-hidden="true">
        <div v-for="row in SKELETON_ROW_COUNT" :key="row" class="skeleton__row">
          <span class="skeleton__bar skeleton__bar--short"></span>
          <span class="skeleton__bar"></span>
          <span class="skeleton__bar skeleton__bar--short"></span>
          <span class="skeleton__bar skeleton__bar--short"></span>
        </div>
      </div>
    </div>

    <div v-else-if="orders.length === 0" class="table-state" data-testid="empty-orders">
      <template v-if="hasActiveFilters">
        <p class="table-state__title">No production orders match your filters.</p>
        <p class="table-state__detail">Try a different search, or show every order again.</p>
        <button type="button" class="btn btn--secondary" @click="emit('reset-filters')">
          Reset filters
        </button>
      </template>
      <template v-else>
        <p class="table-state__title">No production orders yet.</p>
        <p class="table-state__detail">Use "New order" above to schedule the first one.</p>
      </template>
    </div>

    <template v-else>
      <!-- Shown only in the card layout, where the sortable column headers are hidden. -->
      <div class="card-sort">
        <label :for="sortSelectId" class="field-label">Sort by</label>
        <select
          :id="sortSelectId"
          class="input card-sort__select"
          :value="sortBy"
          @change="emit('sort-change', $event.target.value)"
        >
          <option v-for="option in SORT_OPTIONS" :key="option.value" :value="option.value">
            {{ option.label }}
          </option>
        </select>
        <button
          type="button"
          class="btn btn--secondary"
          data-testid="sort-direction"
          :aria-label="`Sort order: ${sortDirectionLabel}. Select to reverse.`"
          @click="emit('sort-change', sortBy)"
        >
          <svg class="btn__icon" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
            <path
              d="M6.3 2.3a1 1 0 0 1 1.4 0l3 3a1 1 0 1 1-1.4 1.4L8 5.42V17a1 1 0 1 1-2 0V5.41L4.7 6.7a1 1 0 0 1-1.4-1.4l3-3zM13 3a1 1 0 0 1 1 1v10.59l1.3-1.3a1 1 0 1 1 1.4 1.42l-3 3a1 1 0 0 1-1.4 0l-3-3a1 1 0 1 1 1.4-1.42l1.3 1.3V4a1 1 0 0 1 1-1z"
            />
          </svg>
          {{ sortDirectionLabel }}
        </button>
      </div>

      <!-- Explicit roles keep this a table for screen readers when the card layout
           changes the CSS display of its parts. -->
      <table class="orders-table" role="table">
        <caption class="sr-only">
          Production orders, {{ sortDescription }}
        </caption>
        <thead role="rowgroup">
          <tr role="row">
            <th scope="col" role="columnheader" :aria-sort="ariaSort('order_number')">
              <button type="button" class="sort-btn" @click="emit('sort-change', 'order_number')">
                Order ID
                <span
                  class="sort-indicator"
                  :class="{ 'sort-indicator--idle': !isSortedBy('order_number') }"
                  aria-hidden="true"
                >{{ sortIndicator('order_number') }}</span>
              </button>
            </th>
            <th scope="col" role="columnheader">Product / SKU</th>
            <th scope="col" role="columnheader" class="col-workstation">Workstation</th>
            <th scope="col" role="columnheader" class="num-col" :aria-sort="ariaSort('quantity')">
              <button type="button" class="sort-btn" @click="emit('sort-change', 'quantity')">
                Quantity
                <span
                  class="sort-indicator"
                  :class="{ 'sort-indicator--idle': !isSortedBy('quantity') }"
                  aria-hidden="true"
                >{{ sortIndicator('quantity') }}</span>
              </button>
            </th>
            <th scope="col" role="columnheader" :aria-sort="ariaSort('priority_score')">
              <button type="button" class="sort-btn" @click="emit('sort-change', 'priority_score')">
                Priority
                <span
                  class="sort-indicator"
                  :class="{ 'sort-indicator--idle': !isSortedBy('priority_score') }"
                  aria-hidden="true"
                >{{ sortIndicator('priority_score') }}</span>
              </button>
            </th>
            <th scope="col" role="columnheader" :aria-sort="ariaSort('due_date')">
              <button type="button" class="sort-btn" @click="emit('sort-change', 'due_date')">
                Due Date
                <span
                  class="sort-indicator"
                  :class="{ 'sort-indicator--idle': !isSortedBy('due_date') }"
                  aria-hidden="true"
                >{{ sortIndicator('due_date') }}</span>
              </button>
            </th>
            <th scope="col" role="columnheader">Status</th>
            <th scope="col" role="columnheader">Actions</th>
          </tr>
        </thead>
        <tbody role="rowgroup">
          <tr
            v-for="order in orders"
            :key="order.id"
            role="row"
            class="order-row"
            :class="{ 'order-row--overdue': order.is_overdue }"
            data-testid="order-row"
          >
            <td role="cell" class="cell-order">
              <button
                type="button"
                class="order-number order-link"
                :aria-label="`${order.order_number}: open details`"
                data-testid="open-order"
                @click="emit('open-order', order.id)"
              >{{ order.order_number }}</button>
            </td>
            <td role="cell" class="cell-product">
              <div class="product-name">{{ order.product_name }}</div>
              <div v-if="order.sku || order.notes" class="product-meta">
                <span v-if="order.sku" class="sku-tag">{{ order.sku }}</span>
                <span v-if="order.notes" class="order-notes" :title="order.notes">
                  {{ order.notes }}
                </span>
              </div>
              <!-- Shown only on mid-size screens, where the Workstation column is folded in here. -->
              <div class="product-workstation">
                Workstation:
                <template v-if="order.workstation">{{ order.workstation }}</template>
                <span v-else class="muted">Unassigned</span>
              </div>
            </td>
            <td role="cell" class="cell-workstation">
              <span class="cell-label" aria-hidden="true">Workstation</span>
              <span data-testid="workstation">
                <template v-if="order.workstation">{{ order.workstation }}</template>
                <span v-else class="muted">Unassigned</span>
              </span>
            </td>
            <td role="cell" class="cell-qty num-col">
              <span class="cell-label" aria-hidden="true">Quantity</span>
              {{ order.quantity.toLocaleString('en-US') }}
              <ProgressBar
                class="qty-progress"
                size="sm"
                :completed="order.completed_quantity ?? 0"
                :planned="order.quantity"
                :label="`${order.order_number} production progress`"
              />
            </td>
            <td role="cell" class="cell-priority">
              <span class="cell-label" aria-hidden="true">Priority</span>
              <div class="priority-cell">
                <span
                  class="score-pill"
                  :class="`score-pill--${order.priority_band}`"
                  :aria-hidden="isRanked(order) ? undefined : 'true'"
                  data-testid="priority-score"
                >{{ isRanked(order) ? order.priority_score : '—' }}</span>
                <span class="priority-detail">
                  <span
                    class="priority-level"
                    :class="`priority-level--${order.priority_band}`"
                    data-testid="priority-level"
                  >{{ priorityBandLabel(order.priority_band) }}</span>
                  <span class="tier-label" data-testid="priority-tier">Planner: {{ tierLabel(order.priority_tier) }}</span>
                </span>
              </div>
            </td>
            <td role="cell" class="cell-due">
              <span class="cell-label" aria-hidden="true">Due date</span>
              <time class="due-date" :datetime="order.due_date">{{ formatDisplayDate(order.due_date) }}</time>
              <div class="due-hint" :class="{ 'due-hint--overdue': order.is_overdue }">
                {{ formatDueHint(order) }}
              </div>
            </td>
            <td role="cell" class="cell-status">
              <StatusBadge :status="order.status" />
            </td>
            <td role="cell" class="cell-actions">
              <StatusToggleButton
                :order-id="order.id"
                :order-number="order.order_number"
                :status="order.status"
                :allowed-transitions="order.allowed_transitions"
                :primary-next-status="order.primary_next_status"
                :disabled="isRowUpdating(order.id)"
                @transition="handleTransition"
                @request-cancel="confirmCancel(order)"
              >
                <button
                  type="button"
                  class="btn btn--sm btn--danger-quiet"
                  data-testid="delete-order-btn"
                  :disabled="isRowUpdating(order.id)"
                  :aria-label="`Delete order ${order.order_number}`"
                  @click="confirmDelete(order)"
                >
                  Delete
                </button>
              </StatusToggleButton>
            </td>
          </tr>
        </tbody>
      </table>
    </template>

    <ConfirmDialog
      v-if="pendingConfirmation"
      :title="pendingConfirmation.title"
      :message="pendingConfirmation.message"
      :confirm-label="pendingConfirmation.confirmLabel"
      :cancel-label="pendingConfirmation.cancelLabel"
      @confirm="answerConfirmation(true)"
      @cancel="answerConfirmation(false)"
    />
  </div>
</template>

<style scoped>
/*
 * Three layouts:
 *   1280px and wider: the full table.
 *   1024–1279px: the Workstation column folds into the product cell.
 *   1023px and narrower: each order becomes a card (StatusToggleButton.vue uses the same
 *   breakpoint for its buttons).
 * The table always fits its card, so the header can stay visible while the page scrolls.
 */
.table-card {
  background-color: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-card);
  /* Clips the corners without becoming a scroll container, so the sticky header works. */
  overflow: clip;
  transition: opacity var(--duration-fast) ease;
}

.table-card--busy {
  opacity: 0.6;
}

/* ---- Load, empty and error states ---- */
.table-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-8) var(--space-6);
  text-align: center;
  color: var(--color-text-secondary);
}

.table-state__title {
  margin: 0;
  font-weight: 600;
  color: var(--color-text);
}

.table-state__detail {
  margin: 0 0 var(--space-2);
  font-size: var(--text-sm);
}

.table-state--loading {
  align-items: stretch;
  padding: var(--space-4);
}

.skeleton {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.skeleton__row {
  display: grid;
  grid-template-columns: 1fr 3fr 1fr 1fr;
  gap: var(--space-4);
}

.skeleton__bar {
  height: 0.875rem;
  border-radius: var(--radius-sm);
  background-color: var(--color-surface-muted);
  animation: skeleton-pulse 1.4s ease-in-out infinite;
}

.skeleton__bar--short {
  width: 70%;
}

@keyframes skeleton-pulse {
  50% {
    opacity: 0.5;
  }
}

/* ---- Sort control for the card layout ---- */
.card-sort {
  display: none;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin-bottom: var(--space-3);
}

.card-sort__select {
  width: auto;
}

/* ---- Table ---- */
.orders-table {
  width: 100%;
  border-collapse: collapse;
  font-size: var(--text-sm);
}

.orders-table th {
  position: sticky;
  top: 0;
  z-index: 1;
  padding: var(--space-3);
  background-color: var(--color-surface-muted);
  /* A shadow, not a border: collapsed borders do not travel with a sticky header. */
  box-shadow: inset 0 -1px 0 var(--color-border);
  text-align: left;
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-text-secondary);
  white-space: nowrap;
}

.orders-table td {
  padding: var(--space-3);
  border-bottom: 1px solid var(--color-border);
  vertical-align: middle;
  color: var(--color-text);
}

.orders-table tbody tr:last-child td {
  border-bottom: 0;
}

.orders-table tbody tr:hover {
  background-color: var(--color-bg);
}

.order-row--overdue,
.orders-table tbody tr.order-row--overdue:hover {
  background-color: var(--color-danger-soft);
}

/* A red edge marks overdue rows; the due-date cell also says so in words. */
.order-row--overdue > td:first-child {
  box-shadow: inset 4px 0 0 var(--color-danger-accent);
}

.sort-btn {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  min-height: 1.5rem;
  padding: 0;
  background: none;
  border: none;
  font: inherit;
  color: inherit;
  cursor: pointer;
}

.sort-btn:hover {
  color: var(--color-text);
}

.sort-indicator {
  font-size: 0.7rem;
}

/* Idle (↕) and active (▲ ▼) differ in shape. The muted grey would fall below 4.5:1 on the
   header's tinted background, so the idle arrow keeps the header's own colour. */
.sort-indicator--idle {
  color: var(--color-text-secondary);
}

.num-col {
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.cell-label {
  display: none;
}

/*
 * The card clips rather than scrolls (see .table-card), so no text may force the table
 * wider than the card: free text wraps with overflow-wrap: anywhere, which also lets the
 * table narrow the column, and only short, fixed labels stay on one line.
 */
.order-number {
  /* Room for generated IDs (PO-2026-1001, PO-BULK-000001) on one line; longer custom
     IDs, up to 32 characters, wrap instead. */
  display: inline-block;
  min-width: 14ch;
  font-family: var(--font-mono);
  font-weight: 700;
  overflow-wrap: anywhere;
}

/* The order number opens the detail panel: a link look, with a 32px-tall hit area. */
.order-link {
  min-height: var(--control-height-sm);
  padding: 0;
  border: none;
  background: none;
  color: var(--color-action);
  font-size: inherit;
  text-align: left;
  text-decoration: underline;
  text-underline-offset: 2px;
  cursor: pointer;
}

.order-link:hover {
  color: var(--color-action-hover);
}

.order-link:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 2px;
  border-radius: 2px;
}

.qty-progress {
  margin-top: var(--space-1);
  min-width: 6.5rem;
}

.product-name {
  font-weight: 600;
  overflow-wrap: anywhere;
}

.product-meta {
  display: flex;
  align-items: center;
  /* Notes drop below the SKU when the column is narrow, instead of widening the table. */
  flex-wrap: wrap;
  gap: var(--space-1) var(--space-2);
  margin-top: var(--space-1);
}

.sku-tag {
  /* Keeps its full width beside long notes; wraps only if longer than the whole column. */
  flex-shrink: 0;
  max-width: 100%;
  padding: 0.0625rem 0.375rem;
  border-radius: 4px;
  background-color: var(--color-surface-muted);
  font-family: var(--font-mono);
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
  overflow-wrap: anywhere;
}

.order-notes {
  /* One line ending in an ellipsis; the full note is in the tooltip. A line clamp rather
     than nowrap, so a long note cannot hold the column open. */
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 1;
  line-clamp: 1;
  max-width: 240px;
  overflow: hidden;
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
  overflow-wrap: anywhere;
}

.product-workstation {
  display: none;
  margin-top: var(--space-1);
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
  overflow-wrap: anywhere;
}

.cell-workstation {
  overflow-wrap: anywhere;
}

.muted {
  color: var(--color-text-secondary);
  font-style: italic;
}

/* ---- Priority ---- */
.priority-cell {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
}

.score-pill {
  min-width: 2.25rem;
  padding: 0.125rem 0.375rem;
  border-radius: var(--radius-sm);
  background-color: var(--color-surface-muted);
  color: #334155;
  font-weight: 700;
  text-align: center;
  font-variant-numeric: tabular-nums;
}

/* Only the levels that need attention get colour. */
.score-pill--critical {
  background-color: #fee2e2;
  color: var(--color-danger);
}

.score-pill--high {
  background-color: var(--color-high-soft);
  color: var(--color-high);
}

.score-pill--none {
  background-color: transparent;
  color: var(--color-text-secondary);
}

.priority-detail {
  display: flex;
  flex-direction: column;
  line-height: var(--leading-tight);
}

/* The level is written out so it never depends on colour alone. */
.priority-level {
  font-weight: 600;
  white-space: nowrap;
}

.priority-level--critical {
  color: var(--color-danger);
}

.priority-level--high {
  color: var(--color-high);
}

.priority-level--none {
  font-weight: 400;
  color: var(--color-text-secondary);
}

.tier-label {
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
  white-space: nowrap;
}

/* ---- Due date ---- */
.due-date {
  display: block;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

.due-hint {
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
  /* Short phrases ("1 day overdue") read as one unit; the card layout lets them wrap. */
  white-space: nowrap;
}

.due-hint--overdue {
  color: var(--color-danger);
  font-weight: 700;
}

/* ---- Mid-size screens: fold the Workstation column into the product cell ---- */
@media (max-width: 1279px) {
  .col-workstation,
  .cell-workstation {
    display: none;
  }

  .product-workstation {
    display: block;
  }

  /* Narrower side padding, so all seven columns fit a 1024px screen such as a tablet
     in landscape. (The card layout below sets its own cell padding.) */
  .orders-table th,
  .orders-table td {
    padding-left: var(--space-2);
    padding-right: var(--space-2);
  }
}

/* ---- Tablets and phones: one card per order ---- */
@media (max-width: 1023px) {
  .table-card--rows {
    background-color: transparent;
    border: 0;
    border-radius: 0;
    box-shadow: none;
    overflow: visible;
  }

  .card-sort {
    display: flex;
  }

  .orders-table {
    display: block;
  }

  /* The column headers stay available to screen readers. */
  .orders-table thead {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
  }

  /* Cards show the Workstation cell again, so its header must be back too, or screen
     readers would pair each cell with the wrong header. */
  .orders-table th.col-workstation {
    display: table-cell;
  }

  .orders-table tbody {
    display: grid;
    gap: var(--space-3);
  }

  .orders-table .order-row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    grid-template-areas:
      'order status'
      'product product'
      'workstation qty'
      'priority due'
      'actions actions';
    gap: var(--space-3) var(--space-4);
    padding: var(--space-4);
    background-color: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    box-shadow: var(--shadow-card);
  }

  .orders-table .order-row:hover {
    background-color: var(--color-surface);
  }

  .orders-table .order-row--overdue,
  .orders-table .order-row--overdue:hover {
    background-color: var(--color-surface);
    border-left: 4px solid var(--color-danger-accent);
  }

  .order-row--overdue > td:first-child {
    box-shadow: none;
  }

  .orders-table .order-row > td {
    display: block;
    min-width: 0;
    padding: 0;
    border: 0;
  }

  .cell-label {
    display: block;
    margin-bottom: 0.125rem;
    font-size: var(--text-xs);
    font-weight: 600;
    color: var(--color-text-muted);
  }

  .cell-order {
    grid-area: order;
    align-self: center;
  }

  .cell-status {
    grid-area: status;
    justify-self: end;
    align-self: center;
  }

  .cell-product {
    grid-area: product;
  }

  .orders-table .order-row > .cell-workstation {
    display: block;
    grid-area: workstation;
  }

  .product-workstation {
    display: none;
  }

  .cell-qty {
    grid-area: qty;
    text-align: left;
  }

  .cell-priority {
    grid-area: priority;
  }

  .cell-due {
    grid-area: due;
  }

  .due-hint {
    white-space: normal;
  }

  .orders-table .order-row > .cell-actions {
    grid-area: actions;
    padding-top: var(--space-3);
    border-top: 1px solid var(--color-border);
  }

  .order-notes {
    max-width: 100%;
  }
}
</style>
