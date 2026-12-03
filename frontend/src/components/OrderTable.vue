<script setup>
import StatusBadge from './StatusBadge.vue';
import StatusToggleButton from './StatusToggleButton.vue';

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
});

const emit = defineEmits(['transition-status', 'delete-order', 'sort-change']);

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

function sortIndicator(column) {
  if (props.sortBy !== column) return '';
  return props.sortDir === 'asc' ? ' ▲' : ' ▼';
}

function handleTransition(payload) {
  emit('transition-status', payload);
}

function handleDelete(id) {
  emit('delete-order', id);
}
</script>

<template>
  <div class="table-card">
    <div v-if="loading && orders.length === 0" class="table-state" data-testid="loading-orders">
      Loading production orders...
    </div>

    <div v-else-if="orders.length === 0" class="table-state" data-testid="empty-orders">
      No production orders match your current filters.
    </div>

    <div v-else class="table-scroll">
      <table class="orders-table">
        <thead>
          <tr>
            <th>
              <button type="button" class="sort-btn" @click="emit('sort-change', 'order_number')">
                Order #{{ sortIndicator('order_number') }}
              </button>
            </th>
            <th>Product / SKU</th>
            <th>Workstation</th>
            <th class="num-col">
              <button type="button" class="sort-btn" @click="emit('sort-change', 'quantity')">
                Qty{{ sortIndicator('quantity') }}
              </button>
            </th>
            <th>
              <button type="button" class="sort-btn" @click="emit('sort-change', 'priority_score')">
                Priority{{ sortIndicator('priority_score') }}
              </button>
            </th>
            <th>
              <button type="button" class="sort-btn" @click="emit('sort-change', 'due_date')">
                Due Date{{ sortIndicator('due_date') }}
              </button>
            </th>
            <th>Status</th>
            <th>Actions</th>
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
                <span class="sku-tag">{{ order.sku }}</span>
                <span v-if="order.notes" class="order-notes" :title="order.notes">
                  {{ order.notes }}
                </span>
              </div>
            </td>
            <td>{{ order.workstation }}</td>
            <td class="num-col">{{ order.quantity.toLocaleString() }}</td>
            <td>
              <div class="priority-cell">
                <span class="score-pill" :class="`score-pill--${order.priority_band}`">
                  {{ order.priority_score }}
                </span>
                <span class="tier-label">{{ order.priority_tier }}</span>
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
                  :status="order.status"
                  :allowed-transitions="order.allowed_transitions"
                  :disabled="isRowUpdating(order.id)"
                  @transition="handleTransition"
                />
                <button
                  type="button"
                  class="delete-btn"
                  data-testid="delete-order-btn"
                  :disabled="isRowUpdating(order.id)"
                  :aria-label="`Delete order ${order.order_number}`"
                  @click="handleDelete(order.id)"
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
}

.table-state {
  padding: 2.5rem 1.5rem;
  text-align: center;
  color: #64748b;
  font-size: 0.95rem;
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
  gap: 0.45rem;
  margin-top: 0.2rem;
}

.sku-tag {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 0.74rem;
  padding: 0.1rem 0.4rem;
  background: #f1f5f9;
  border-radius: 4px;
  color: #475569;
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
  color: #64748b;
}

.tier-label {
  text-transform: capitalize;
  font-size: 0.78rem;
  color: #64748b;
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
</style>
