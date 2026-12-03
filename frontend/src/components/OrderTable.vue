<script setup>
import { computed } from 'vue';
import StatusBadge from './StatusBadge.vue';
import StatusToggleButton from './StatusToggleButton.vue';
import { priorityBandLabel } from '../constants/priorityBands.js';
import { PRIORITY_TIER_OPTIONS } from '../constants/priorityTiers.js';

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

const emit = defineEmits(['transition-status', 'delete-order', 'sort-change', 'retry', 'reset-filters']);

const SORT_COLUMN_NAMES = {
  order_number: 'order ID',
  quantity: 'quantity',
  priority_score: 'priority score',
  due_date: 'due date',
};

const sortDescription = computed(() => {
  const column = SORT_COLUMN_NAMES[props.sortBy] ?? props.sortBy;
  return `sorted by ${column}, ${props.sortDir === 'asc' ? 'ascending' : 'descending'}`;
});

function isRowUpdating(id) {
  return props.updatingIds.includes(id);
}

function formatDueHint(order) {
  if (order.status === 'completed' || order.status === 'cancelled') {
    return 'Closed';
  }
  if (order.days_until_due < 0) {
    const days = Math.abs(order.days_until_due);
    return `${days}d overdue`;
  }
  if (order.days_until_due === 0) {
    return 'Due today';
  }
  if (order.days_until_due === 1) {
    return 'Due tomorrow';
  }
  return `In ${order.days_until_due}d`;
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

function confirmDelete(order) {
  const confirmed = window.confirm(`Delete order ${order.order_number}? This cannot be undone.`);
  if (confirmed) {
    emit('delete-order', order.id);
  }
}
</script>

<template>
  <div
    class="table-card"
    :class="{ 'table-card--busy': loading && orders.length > 0 }"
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
      <button type="button" class="state-btn" @click="emit('retry')">Try again</button>
    </div>

    <div
      v-else-if="loading && orders.length === 0"
      class="table-state"
      role="status"
      data-testid="loading-orders"
    >
      Loading production orders...
    </div>

    <div v-else-if="orders.length === 0" class="table-state" data-testid="empty-orders">
      <template v-if="hasActiveFilters">
        <p class="table-state__title">No production orders match your filters.</p>
        <button type="button" class="state-btn" @click="emit('reset-filters')">Reset filters</button>
      </template>
      <template v-else>
        <p class="table-state__title">No production orders yet.</p>
        <p class="table-state__detail">Use "New order" above to schedule the first one.</p>
      </template>
    </div>

    <div v-else class="table-scroll">
      <table class="orders-table">
        <caption class="sr-only">
          Production orders, {{ sortDescription }}
        </caption>
        <thead>
          <tr>
            <th scope="col" :aria-sort="ariaSort('order_number')">
              <button type="button" class="sort-btn" @click="emit('sort-change', 'order_number')">
                Order ID
                <span
                  class="sort-indicator"
                  :class="{ 'sort-indicator--idle': !isSortedBy('order_number') }"
                  aria-hidden="true"
                >{{ sortIndicator('order_number') }}</span>
              </button>
            </th>
            <th scope="col">Product / SKU</th>
            <th scope="col">Workstation</th>
            <th scope="col" class="num-col" :aria-sort="ariaSort('quantity')">
              <button type="button" class="sort-btn" @click="emit('sort-change', 'quantity')">
                Qty
                <span
                  class="sort-indicator"
                  :class="{ 'sort-indicator--idle': !isSortedBy('quantity') }"
                  aria-hidden="true"
                >{{ sortIndicator('quantity') }}</span>
              </button>
            </th>
            <th scope="col" :aria-sort="ariaSort('priority_score')">
              <button type="button" class="sort-btn" @click="emit('sort-change', 'priority_score')">
                Priority
                <span
                  class="sort-indicator"
                  :class="{ 'sort-indicator--idle': !isSortedBy('priority_score') }"
                  aria-hidden="true"
                >{{ sortIndicator('priority_score') }}</span>
              </button>
            </th>
            <th scope="col" :aria-sort="ariaSort('due_date')">
              <button type="button" class="sort-btn" @click="emit('sort-change', 'due_date')">
                Due Date
                <span
                  class="sort-indicator"
                  :class="{ 'sort-indicator--idle': !isSortedBy('due_date') }"
                  aria-hidden="true"
                >{{ sortIndicator('due_date') }}</span>
              </button>
            </th>
            <th scope="col">Status</th>
            <th scope="col">Actions</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="order in orders"
            :key="order.id"
            :class="{ 'row--overdue': order.is_overdue }"
            data-testid="order-row"
          >
            <td class="order-num-cell">
              <span class="order-number">{{ order.order_number }}</span>
            </td>
            <td>
              <div class="product-name">{{ order.product_name }}</div>
              <div class="product-meta">
                <span v-if="order.sku" class="sku-tag">{{ order.sku }}</span>
                <span v-if="order.notes" class="order-notes" :title="order.notes">
                  {{ order.notes }}
                </span>
              </div>
            </td>
            <td data-testid="workstation">
              <template v-if="order.workstation">{{ order.workstation }}</template>
              <span v-else class="muted">Unassigned</span>
            </td>
            <td class="num-col">{{ order.quantity.toLocaleString('en-US') }}</td>
            <td>
              <div class="priority-cell">
                <span
                  class="score-pill"
                  :class="`score-pill--${order.priority_band}`"
                  data-testid="priority-score"
                >{{ order.priority_score }}</span>
                <span class="priority-detail">
                  <span
                    class="priority-level"
                    :class="`priority-level--${order.priority_band}`"
                    data-testid="priority-level"
                  >{{ priorityBandLabel(order.priority_band) }}</span>
                  <span class="tier-label" data-testid="priority-tier">{{ tierLabel(order.priority_tier) }} tier</span>
                </span>
              </div>
            </td>
            <td>
              <div class="due-date">{{ order.due_date }}</div>
              <div class="due-hint" :class="{ 'due-hint--overdue': order.is_overdue }">
                {{ formatDueHint(order) }}
              </div>
            </td>
            <td>
              <StatusBadge :status="order.status" />
            </td>
            <td>
              <div class="actions-cell">
                <StatusToggleButton
                  :order-id="order.id"
                  :order-number="order.order_number"
                  :status="order.status"
                  :allowed-transitions="order.allowed_transitions"
                  :primary-next-status="order.primary_next_status"
                  :disabled="isRowUpdating(order.id)"
                  @transition="handleTransition"
                />
                <button
                  type="button"
                  class="delete-btn"
                  data-testid="delete-order-btn"
                  :disabled="isRowUpdating(order.id)"
                  :aria-label="`Delete order ${order.order_number}`"
                  @click="confirmDelete(order)"
                >
                  Delete
                </button>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>

<style scoped>
.table-card {
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 12px;
  overflow: hidden;
  box-shadow: 0 1px 3px rgba(15, 23, 42, 0.05);
  transition: opacity 0.15s ease;
}

.table-card--busy {
  opacity: 0.6;
}

.table-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.5rem;
  padding: 2.5rem 1.5rem;
  text-align: center;
  color: #475569;
  font-size: 0.95rem;
}

.table-state__title {
  margin: 0;
  font-weight: 600;
  color: #0f172a;
}

.table-state__detail {
  margin: 0;
  font-size: 0.88rem;
}

.state-btn {
  margin-top: 0.25rem;
  padding: 0.45rem 0.9rem;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  background: #ffffff;
  font: inherit;
  font-size: 0.85rem;
  font-weight: 600;
  color: #0f172a;
  cursor: pointer;
}

.state-btn:hover {
  background: #f8fafc;
}

.table-scroll {
  overflow-x: auto;
}

.orders-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.88rem;
}

.orders-table thead {
  background: #f8fafc;
  border-bottom: 1px solid #e2e8f0;
}

.orders-table th {
  text-align: left;
  padding: 0.75rem 0.9rem;
  font-size: 0.76rem;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: #475569;
  font-weight: 700;
  white-space: nowrap;
}

.orders-table td {
  padding: 0.85rem 0.9rem;
  border-bottom: 1px solid #f1f5f9;
  vertical-align: middle;
  color: #1e293b;
}

.orders-table tbody tr:hover {
  background-color: #f8fafc;
}

.row--overdue {
  background-color: #fffafa;
}

.sort-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  background: none;
  border: none;
  padding: 0;
  font: inherit;
  color: inherit;
  text-transform: inherit;
  letter-spacing: inherit;
  cursor: pointer;
}

.sort-btn:hover {
  color: #0f172a;
}

.sort-indicator {
  font-size: 0.7rem;
}

.sort-indicator--idle {
  color: #94a3b8;
}

.num-col {
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.order-number {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-weight: 700;
  color: #0f172a;
  white-space: nowrap;
}

.product-name {
  font-weight: 600;
  color: #0f172a;
}

.product-meta {
  display: flex;
  align-items: center;
  /* Notes drop below the SKU when the column is narrow, instead of widening the table. */
  flex-wrap: wrap;
  gap: 0.2rem 0.45rem;
  margin-top: 0.2rem;
}

.sku-tag {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 0.74rem;
  padding: 0.1rem 0.4rem;
  background: #f1f5f9;
  border-radius: 4px;
  color: #475569;
  /* Keep codes like SKU-CNC-401 on one line when the notes beside them are long. */
  white-space: nowrap;
  flex-shrink: 0;
}

.order-notes {
  font-size: 0.76rem;
  color: #64748b;
  max-width: 240px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.priority-cell {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
}

.score-pill {
  min-width: 2rem;
  text-align: center;
  padding: 0.18rem 0.45rem;
  border-radius: 6px;
  font-weight: 700;
  font-size: 0.8rem;
  font-variant-numeric: tabular-nums;
}

.score-pill--critical {
  background: #fee2e2;
  color: #b91c1c;
}

.score-pill--high {
  background: #ffedd5;
  color: #c2410c;
}

.score-pill--medium {
  background: #fef9c3;
  color: #a16207;
}

.score-pill--low {
  background: #e0f2fe;
  color: #0369a1;
}

.score-pill--none {
  background: #f1f5f9;
  color: #475569;
}

.priority-detail {
  display: flex;
  flex-direction: column;
  line-height: 1.25;
}

/* The level is written out so it never depends on colour alone. */
.priority-level {
  font-size: 0.8rem;
  font-weight: 700;
  white-space: nowrap;
}

.priority-level--critical {
  color: #b91c1c;
}

.priority-level--high {
  color: #c2410c;
}

.priority-level--medium {
  color: #a16207;
}

.priority-level--low {
  color: #0369a1;
}

.priority-level--none {
  color: #475569;
}

.tier-label {
  font-size: 0.75rem;
  color: #64748b;
  white-space: nowrap;
}

.muted {
  color: #64748b;
  font-style: italic;
}

.due-date {
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.due-hint {
  font-size: 0.75rem;
  color: #64748b;
}

.due-hint--overdue {
  color: #dc2626;
  font-weight: 700;
}

.actions-cell {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  flex-wrap: wrap;
  /* Room for the status buttons on one line (Delete below), as on wide screens. */
  min-width: 14rem;
}

.delete-btn {
  padding: 0.32rem 0.6rem;
  border-radius: 6px;
  font-size: 0.78rem;
  font-weight: 600;
  background: #ffffff;
  color: #64748b;
  border: 1px solid #e2e8f0;
  cursor: pointer;
}

.delete-btn:hover:not(:disabled) {
  background: #fef2f2;
  color: #b91c1c;
  border-color: #fecaca;
}

.delete-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}
</style>
