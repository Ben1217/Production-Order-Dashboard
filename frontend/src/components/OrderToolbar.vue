<script setup>
import { useId } from 'vue';
import StatusFilter from './StatusFilter.vue';
import { DUE_FILTER_ALL, DUE_FILTER_OPTIONS } from '../constants/dueFilters.js';
import { PRIORITY_TIER_OPTIONS } from '../constants/priorityTiers.js';

/** Search and filter fields for the order list, each with a visible label. */
defineProps({
  search: {
    type: String,
    default: '',
  },
  statuses: {
    type: Array,
    default: () => [],
  },
  /** Orders per status (`summary.byStatus`), shown in the status list. */
  statusCounts: {
    type: Object,
    default: () => ({}),
  },
  /** The planner priority filter: a tier value, or 'all'. */
  priorityTier: {
    type: String,
    default: 'all',
  },
  /** The due-date filter: 'all', 'overdue' or 'due_soon'. */
  due: {
    type: String,
    default: DUE_FILTER_ALL,
  },
});

const emit = defineEmits(['search', 'statuses', 'priority-tier', 'due']);

const searchId = useId();
const priorityId = useId();
const dueId = useId();
</script>

<template>
  <div class="toolbar card" role="search" aria-label="Find orders">
    <div class="toolbar__field toolbar__field--search">
      <label :for="searchId" class="field-label">Search orders</label>
      <input
        :id="searchId"
        :value="search"
        type="search"
        class="input"
        placeholder="Order, product, SKU or workstation"
        data-testid="order-search"
        @input="emit('search', $event.target.value)"
      />
    </div>

    <div class="toolbar__field">
      <!-- The dropdown button names itself ("Status filter: ..."), so this text is visual only. -->
      <span class="field-label" aria-hidden="true">Status</span>
      <StatusFilter :selected="statuses" :counts="statusCounts" @change="emit('statuses', $event)" />
    </div>

    <div class="toolbar__field">
      <label :for="priorityId" class="field-label">Planner priority</label>
      <select
        :id="priorityId"
        class="input"
        :value="priorityTier"
        data-testid="priority-filter"
        @change="emit('priority-tier', $event.target.value)"
      >
        <option value="all">All</option>
        <option v-for="tier in PRIORITY_TIER_OPTIONS" :key="tier.value" :value="tier.value">
          {{ tier.label }}
        </option>
      </select>
    </div>

    <div class="toolbar__field">
      <label :for="dueId" class="field-label">Due date</label>
      <select
        :id="dueId"
        class="input"
        :value="due"
        data-testid="due-filter"
        @change="emit('due', $event.target.value)"
      >
        <option v-for="option in DUE_FILTER_OPTIONS" :key="option.value" :value="option.value">
          {{ option.label }}
        </option>
      </select>
    </div>
  </div>
</template>

<style scoped>
.toolbar {
  display: grid;
  grid-template-columns: minmax(0, 2fr) repeat(3, minmax(0, 1fr));
  gap: var(--space-4);
  padding: var(--space-4);
}

.toolbar__field {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  min-width: 0;
}

@media (max-width: 767px) {
  .toolbar {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: var(--space-3);
  }

  .toolbar__field--search {
    grid-column: 1 / -1;
  }
}

@media (max-width: 380px) {
  .toolbar {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
