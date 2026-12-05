<script setup>
import { computed } from 'vue';
import BarList from './BarList.vue';
import ProgressBar from './ProgressBar.vue';
import { ORDER_STATUS_OPTIONS } from '../constants/orderStatuses.js';
import { formatDueHint } from '../utils/formatDate.js';

/**
 * Board-wide insights from the API summary: orders needing attention, orders by status, and
 * planned versus produced units. The summary covers every order, whatever the filters.
 */
const props = defineProps({
  summary: {
    type: Object,
    required: true,
  },
});

const emit = defineEmits(['open-order']);

/** Workstation rows shown before the rest fold into one "other" row. */
const WORKSTATION_ROW_LIMIT = 6;

const REASON_LABELS = Object.freeze({
  overdue: { label: 'Overdue', tone: 'danger' },
  critical: { label: 'Critical priority', tone: 'danger' },
  on_hold: { label: 'On hold', tone: 'warning' },
});

const numberFormat = new Intl.NumberFormat('en-US');
const format = (value) => numberFormat.format(value);
const plural = (count, word) => `${format(count)} ${word}${count === 1 ? '' : 's'}`;
const floorPercent = (part, whole) => (whole > 0 ? Math.floor((part * 100) / whole) : 0);

const attentionOrders = computed(() => props.summary.attention?.orders ?? []);
const attentionCount = computed(() => props.summary.attention?.count ?? 0);

function reasonsOf(order) {
  return order.reasons.map((reason) => ({ key: reason, ...(REASON_LABELS[reason] ?? { label: reason, tone: 'neutral' }) }));
}

const statusRows = computed(() => {
  const counts = ORDER_STATUS_OPTIONS.map((option) => props.summary.byStatus?.[option.value] ?? 0);
  const total = counts.reduce((sum, count) => sum + count, 0);
  const largest = Math.max(0, ...counts);
  return ORDER_STATUS_OPTIONS.map((option, index) => {
    const count = counts[index];
    const share = total > 0 ? Math.round((count * 100) / total) : 0;
    return {
      key: option.value,
      label: option.label,
      value: count,
      max: largest,
      valueLabel: format(count),
      detail: `${plural(count, 'order')}, ${share}% of all ${format(total)}`,
      cells: [option.label, format(count), `${share}%`],
    };
  });
});

const production = computed(
  () =>
    props.summary.production ?? {
      plannedUnits: 0,
      completedUnits: 0,
      remainingUnits: 0,
      completionPercent: 0,
      byWorkstation: [],
    },
);

function foldWorkstations(stations) {
  if (stations.length <= WORKSTATION_ROW_LIMIT) return stations;
  const shown = stations.slice(0, WORKSTATION_ROW_LIMIT - 1);
  const rest = stations.slice(WORKSTATION_ROW_LIMIT - 1);
  const other = rest.reduce(
    (sum, station) => ({
      ...sum,
      plannedUnits: sum.plannedUnits + station.plannedUnits,
      completedUnits: sum.completedUnits + station.completedUnits,
      orderCount: sum.orderCount + station.orderCount,
    }),
    { key: 'other', name: `${rest.length} other workstations`, plannedUnits: 0, completedUnits: 0, orderCount: 0 },
  );
  return [...shown, other];
}

const workstationRows = computed(() =>
  foldWorkstations(production.value.byWorkstation ?? []).map((station) => {
    const name = station.name ?? (station.workstation || 'Unassigned');
    const percent = floorPercent(station.completedUnits, station.plannedUnits);
    return {
      key: station.key ?? `ws-${station.workstation}`,
      label: name,
      value: station.completedUnits,
      max: station.plannedUnits,
      valueLabel: `${percent}%`,
      detail:
        `${format(station.completedUnits)} of ${format(station.plannedUnits)} units produced, ` +
        plural(station.orderCount, 'order'),
      cells: [name, format(station.plannedUnits), format(station.completedUnits), `${percent}%`],
    };
  }),
);
</script>

<template>
  <section class="insights" aria-labelledby="insights-heading">
    <div class="insights__header">
      <h2 id="insights-heading" class="section-title">Production insights</h2>
      <p class="insights__scope">Across all orders, whatever the filters below.</p>
    </div>

    <div class="insights__grid">
      <section class="card insights__card" data-testid="attention" aria-labelledby="attention-heading">
        <h3 id="attention-heading" class="insights__title">Needs attention ({{ format(attentionCount) }})</h3>
        <p v-if="attentionOrders.length === 0" class="insights__empty">Nothing is overdue, on hold or critical.</p>
        <template v-else>
          <ul class="attention" role="list">
            <li v-for="order in attentionOrders" :key="order.id" class="attention__item" data-testid="attention-item">
              <div class="attention__main">
                <button
                  type="button"
                  class="attention__open"
                  :aria-label="`Open ${order.order_number}, ${order.product_name}`"
                  @click="emit('open-order', order.id)"
                >{{ order.order_number }}</button>
                <span class="attention__product">{{ order.product_name }}</span>
              </div>
              <div class="attention__meta">
                <span v-for="reason in reasonsOf(order)" :key="reason.key" class="reason" :class="`reason--${reason.tone}`">
                  {{ reason.label }}
                </span>
                <span class="attention__due">{{ formatDueHint(order) }}</span>
              </div>
            </li>
          </ul>
          <p v-if="attentionCount > attentionOrders.length" class="insights__footnote">
            Showing the {{ attentionOrders.length }} most urgent of {{ format(attentionCount) }}.
          </p>
        </template>
      </section>

      <section class="card insights__card" data-testid="status-chart" aria-labelledby="status-chart-heading">
        <h3 id="status-chart-heading" class="insights__title">Orders by status</h3>
        <BarList
          :rows="statusRows"
          label="Number of orders in each status"
          variant="bar"
          :table-headers="['Status', 'Orders', 'Share']"
        />
      </section>

      <section class="card insights__card" data-testid="production" aria-labelledby="production-heading">
        <h3 id="production-heading" class="insights__title">Planned vs produced</h3>
        <p v-if="production.plannedUnits === 0" class="insights__empty">No active or finished orders to measure yet.</p>
        <template v-else>
          <div class="production__headline">
            <p class="production__percent" data-testid="production-percent">{{ production.completionPercent }}%</p>
            <p class="production__caption">
              {{ format(production.completedUnits) }} of {{ format(production.plannedUnits) }} units produced
              <span class="production__remaining">{{ format(production.remainingUnits) }} still to make</span>
            </p>
          </div>
          <ProgressBar
            :completed="production.completedUnits"
            :planned="production.plannedUnits"
            label="Units produced across all orders"
            :show-value="false"
          />
          <h4 class="production__subtitle">By workstation</h4>
          <BarList
            :rows="workstationRows"
            label="Share of planned units produced at each workstation"
            variant="meter"
            :table-headers="['Workstation', 'Planned', 'Produced', 'Progress']"
          />
          <p class="insights__footnote">Cancelled orders are left out.</p>
        </template>
      </section>
    </div>
  </section>
</template>

<style scoped>
.insights {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.insights__header {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--space-1) var(--space-4);
}

.insights__scope {
  margin: 0;
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
}

.insights__grid {
  display: grid;
  grid-template-columns: 1fr;
  gap: var(--space-4);
}

@media (min-width: 900px) {
  .insights__grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

.insights__card {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  min-width: 0;
  padding: var(--space-4);
}

.insights__title {
  margin: 0;
  font-size: var(--text-md);
  font-weight: 700;
}

.insights__empty,
.insights__footnote {
  margin: 0;
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
}

.attention {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
}

.attention__item {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  padding: var(--space-2) 0;
  border-bottom: 1px solid var(--color-border);
}

.attention__item:last-child {
  border-bottom: none;
}

.attention__main {
  display: flex;
  align-items: baseline;
  gap: var(--space-2);
  min-width: 0;
}

/* A text link look, with a 32px-tall hit area. */
.attention__open {
  min-height: var(--control-height-sm);
  padding: 0;
  border: none;
  background: none;
  font: inherit;
  font-size: var(--text-sm);
  font-weight: 700;
  color: var(--color-action);
  text-decoration: underline;
  text-underline-offset: 2px;
  white-space: nowrap;
  cursor: pointer;
}

.attention__open:hover {
  color: var(--color-action-hover);
}

.attention__open:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 2px;
  border-radius: 2px;
}

.attention__product {
  overflow: hidden;
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.attention__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-1) var(--space-2);
}

.reason {
  display: inline-flex;
  align-items: center;
  padding: 0 var(--space-2);
  border-radius: var(--radius-pill);
  font-size: var(--text-xs);
  font-weight: 700;
  line-height: 1.5rem;
}

.reason--danger {
  background-color: var(--color-danger-soft);
  color: var(--color-danger);
}

.reason--warning {
  background-color: var(--color-warning-soft);
  color: var(--color-warning);
}

.reason--neutral {
  background-color: var(--color-surface-muted);
  color: var(--color-text-secondary);
}

.attention__due {
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
}

.production__headline {
  display: flex;
  align-items: center;
  gap: var(--space-3);
}

.production__percent {
  margin: 0;
  font-size: var(--text-2xl);
  font-weight: 700;
  line-height: var(--leading-tight);
  font-variant-numeric: tabular-nums;
}

.production__caption {
  display: flex;
  flex-direction: column;
  margin: 0;
  font-size: var(--text-sm);
  color: var(--color-text);
}

.production__remaining {
  color: var(--color-text-secondary);
}

.production__subtitle {
  margin: var(--space-2) 0 0;
  font-size: var(--text-sm);
  font-weight: 700;
  color: var(--color-text-secondary);
}
</style>
