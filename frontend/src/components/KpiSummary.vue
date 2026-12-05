<script setup>
import { computed } from 'vue';
import { DUE_FILTER_ALL, DUE_SOON_DAYS } from '../constants/dueFilters.js';
import { ACTIVE_STATUSES } from '../constants/orderStatuses.js';

/**
 * The board-wide summary cards. The numbers cover every order (the API computes them
 * before filtering), so they do not change with search or filters. The cards that match
 * a status or due-date filter are buttons: selecting one shows those orders in the list,
 * and selecting it again shows every order.
 */
const props = defineProps({
  /** `summary` from the API. */
  summary: {
    type: Object,
    required: true,
  },
  /** The status filter currently applied to the list. */
  selectedStatuses: {
    type: Array,
    default: () => [],
  },
  /** The due-date filter currently applied to the list: 'all', 'overdue' or 'due_soon'. */
  selectedDue: {
    type: String,
    default: DUE_FILTER_ALL,
  },
});

const emit = defineEmits(['filter-statuses', 'filter-due']);

const numberFormat = new Intl.NumberFormat('en-US');

function isSameSelection(statuses) {
  return (
    statuses.length === props.selectedStatuses.length &&
    statuses.every((status) => props.selectedStatuses.includes(status))
  );
}

const cards = computed(() => {
  const { activeCount, overdueCount, dueSoonCount = 0, averagePriorityScore, byStatus } = props.summary;
  const hasOverdue = overdueCount > 0;
  return [
    {
      key: 'active',
      label: 'Active orders',
      value: numberFormat.format(activeCount),
      note: 'Pending, in progress or on hold',
      statuses: ACTIVE_STATUSES,
    },
    {
      key: 'in_progress',
      label: 'In progress',
      value: numberFormat.format(byStatus.in_progress),
      note: 'Being worked on now',
      statuses: ['in_progress'],
    },
    {
      key: 'pending',
      label: 'Pending',
      value: numberFormat.format(byStatus.pending),
      note: 'Not started yet',
      statuses: ['pending'],
    },
    {
      key: 'overdue',
      label: 'Overdue',
      value: numberFormat.format(overdueCount),
      note: hasOverdue ? 'Needs attention' : 'Nothing is late',
      tone: hasOverdue ? 'danger' : null,
      due: 'overdue',
    },
    {
      key: 'due_soon',
      label: `Due within ${DUE_SOON_DAYS} days`,
      value: numberFormat.format(dueSoonCount),
      note: 'Active, not late yet',
      due: 'due_soon',
    },
    {
      key: 'average',
      label: 'Average priority',
      value: String(averagePriorityScore),
      unit: 'out of 100',
      note: 'Across active orders',
    },
  ].map((card) => ({
    ...card,
    isAction: Boolean(card.statuses || card.due),
    isSelected: card.statuses ? isSameSelection(card.statuses) : card.due === props.selectedDue,
  }));
});

function toggleFilter(card) {
  if (card.due) {
    emit('filter-due', card.isSelected ? DUE_FILTER_ALL : card.due);
    return;
  }
  emit('filter-statuses', card.isSelected ? [] : [...card.statuses]);
}
</script>

<template>
  <section class="summary" aria-label="Production summary">
    <div class="summary__header">
      <h2 class="section-title">Summary</h2>
      <p class="summary__note">Totals for all orders. Search and filters don't change them.</p>
    </div>

    <div class="kpi-grid">
      <template v-for="card in cards" :key="card.key">
        <button
          v-if="card.isAction"
          type="button"
          class="kpi-card kpi-card--action"
          :class="{ 'kpi-card--selected': card.isSelected, 'kpi-card--danger': card.tone === 'danger' }"
          :data-testid="`kpi-${card.key}`"
          @click="toggleFilter(card)"
        >
          <span class="kpi-card__label">{{ card.label }}</span>
          <span class="kpi-card__value">{{ card.value }}</span>
          <span class="kpi-card__note">{{ card.note }}</span>
          <span class="kpi-card__action">
            {{ card.isSelected ? 'Show all orders' : 'Show these orders' }}
            <svg class="kpi-card__chevron" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
              <path
                fill-rule="evenodd"
                d="M7.21 14.77a.75.75 0 0 1 .02-1.06L11.17 10 7.23 6.29a.75.75 0 1 1 1.04-1.08l4.5 4.25a.75.75 0 0 1 0 1.08l-4.5 4.25a.75.75 0 0 1-1.06-.02z"
                clip-rule="evenodd"
              />
            </svg>
          </span>
        </button>

        <div
          v-else
          class="kpi-card"
          :class="{ 'kpi-card--danger': card.tone === 'danger' }"
          :data-testid="`kpi-${card.key}`"
        >
          <span class="kpi-card__label">{{ card.label }}</span>
          <span class="kpi-card__value">
            {{ card.value
            }}<template v-if="card.unit">&nbsp;<span class="kpi-card__unit">{{ card.unit }}</span></template>
          </span>
          <span class="kpi-card__note">{{ card.note }}</span>
        </div>
      </template>
    </div>
  </section>
</template>

<style scoped>
.summary {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.summary__header {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: var(--space-1) var(--space-3);
}

.summary__note {
  margin: 0;
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
}

/* 6 across on wide screens, 3 per row on tablets, 2 per row on phones. */
.kpi-grid {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: var(--space-3);
}

.kpi-card {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--space-1);
  min-width: 0;
  padding: var(--space-4);
  background-color: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-card);
  font: inherit;
  color: var(--color-text);
  text-align: left;
}

.kpi-card--action {
  cursor: pointer;
  transition:
    border-color var(--duration-fast) ease,
    background-color var(--duration-fast) ease;
}

.kpi-card--action:hover {
  border-color: var(--color-action);
}

.kpi-card--selected,
.kpi-card--selected:hover {
  background-color: var(--color-action-soft);
  border-color: var(--color-action);
  box-shadow: inset 0 0 0 1px var(--color-action);
}

/* Red edge as well as red text, so the warning does not rely on colour alone. */
.kpi-card--danger {
  border-left: 4px solid var(--color-danger-accent);
}

.kpi-card__label {
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-text-secondary);
}

.kpi-card__value {
  font-size: var(--text-2xl);
  font-weight: 700;
  line-height: var(--leading-tight);
  font-variant-numeric: tabular-nums;
}

.kpi-card--danger .kpi-card__value,
.kpi-card--danger .kpi-card__note {
  color: var(--color-danger);
}

.kpi-card__unit {
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-text-secondary);
}

.kpi-card__note {
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
}

.kpi-card__action {
  display: inline-flex;
  align-items: center;
  gap: 0.125rem;
  margin-top: auto;
  padding-top: var(--space-2);
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-action);
}

.kpi-card--action:hover .kpi-card__action {
  text-decoration: underline;
}

.kpi-card__chevron {
  width: 1rem;
  height: 1rem;
}

@media (max-width: 1023px) {
  .kpi-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@media (max-width: 640px) {
  .kpi-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .kpi-card__value {
    font-size: var(--text-xl);
  }
}
</style>
