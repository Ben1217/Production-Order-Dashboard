<script setup>
import { computed } from 'vue';
import { findStatusOption } from '../constants/orderStatuses.js';

const props = defineProps({
  status: {
    type: String,
    required: true,
  },
});

const meta = computed(() => {
  return findStatusOption(props.status) ?? { label: props.status, tone: 'pending' };
});
</script>

<template>
  <span
    class="status-badge"
    :class="`status-badge--${meta.tone}`"
    data-testid="status-badge"
    :data-status="status"
  >
    <span class="status-badge__dot" aria-hidden="true"></span>
    <span>{{ meta.label }}</span>
  </span>
</template>

<style scoped>
.status-badge {
  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
  padding: 0.1875rem 0.625rem;
  border: 1px solid transparent;
  border-radius: var(--radius-pill);
  font-size: var(--text-xs);
  font-weight: 600;
  line-height: var(--leading-tight);
  white-space: nowrap;
}

.status-badge__dot {
  width: 0.5rem;
  height: 0.5rem;
  border-radius: 50%;
  background-color: currentColor;
}

/* Colour follows the design rule: blue = moving, amber = waiting on something,
   green = done; not started and cancelled stay neutral (outlined vs filled). */
.status-badge--pending {
  background-color: var(--color-surface);
  color: #334155;
  border-color: var(--color-border-input);
}

.status-badge--in-progress {
  background-color: var(--color-action-soft);
  color: var(--color-action);
  border-color: var(--color-action-border);
}

.status-badge--on-hold {
  background-color: var(--color-warning-soft);
  color: var(--color-warning);
  border-color: var(--color-warning-border);
}

.status-badge--completed {
  background-color: var(--color-success-soft);
  color: var(--color-success);
  border-color: var(--color-success-border);
}

.status-badge--cancelled {
  background-color: var(--color-surface-muted);
  color: var(--color-text-secondary);
  border-color: var(--color-border);
}
</style>
