<script setup>
import { computed } from 'vue';

const props = defineProps({
  status: {
    type: String,
    required: true,
  },
});

const STATUS_META = {
  pending: { label: 'Pending', tone: 'pending' },
  in_progress: { label: 'In Progress', tone: 'in-progress' },
  on_hold: { label: 'On Hold', tone: 'on-hold' },
  completed: { label: 'Completed', tone: 'completed' },
  cancelled: { label: 'Cancelled', tone: 'cancelled' },
};

const meta = computed(() => {
  return STATUS_META[props.status] || { label: props.status, tone: 'pending' };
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
  gap: 0.4rem;
  padding: 0.25rem 0.65rem;
  border-radius: 999px;
  font-size: 0.78rem;
  font-weight: 600;
  line-height: 1.2;
  white-space: nowrap;
  border: 1px solid transparent;
}

.status-badge__dot {
  width: 0.45rem;
  height: 0.45rem;
  border-radius: 50%;
  background-color: currentColor;
}

.status-badge--pending {
  background-color: #eef2ff;
  color: #3730a3;
  border-color: #c7d2fe;
}

.status-badge--in-progress {
  background-color: #ecfeff;
  color: #0e7490;
  border-color: #a5f3fc;
}

.status-badge--on-hold {
  background-color: #fffbeb;
  color: #b45309;
  border-color: #fde68a;
}

.status-badge--completed {
  background-color: #ecfdf5;
  color: #047857;
  border-color: #a7f3d0;
}

.status-badge--cancelled {
  background-color: #f1f5f9;
  color: #475569;
  border-color: #cbd5e1;
}
</style>
