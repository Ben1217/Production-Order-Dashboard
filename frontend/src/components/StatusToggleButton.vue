<script setup>
import { computed } from 'vue';

const props = defineProps({
  orderId: {
    type: Number,
    required: true,
  },
  status: {
    type: String,
    required: true,
  },
  allowedTransitions: {
    type: Array,
    default: null,
  },
  disabled: {
    type: Boolean,
    default: false,
  },
});

const emit = defineEmits(['transition']);

const FALLBACK_TRANSITIONS = {
  pending: ['in_progress', 'on_hold', 'cancelled'],
  in_progress: ['on_hold', 'completed', 'cancelled'],
  on_hold: ['in_progress', 'cancelled'],
  completed: [],
  cancelled: [],
};

const PRIMARY_ACTIONS = {
  pending: { target: 'in_progress', label: 'Start', variant: 'start' },
  in_progress: { target: 'completed', label: 'Complete', variant: 'complete' },
  on_hold: { target: 'in_progress', label: 'Resume', variant: 'resume' },
  completed: { target: null, label: 'Done', variant: 'terminal' },
  cancelled: { target: null, label: 'Cancelled', variant: 'terminal' },
};

const allowed = computed(() => {
  if (Array.isArray(props.allowedTransitions)) {
    return props.allowedTransitions;
  }
  return FALLBACK_TRANSITIONS[props.status] || [];
});

const primaryAction = computed(() => {
  return PRIMARY_ACTIONS[props.status] || { target: null, label: 'Closed', variant: 'terminal' };
});

const canHold = computed(() => allowed.value.includes('on_hold'));
const canCancel = computed(() => allowed.value.includes('cancelled'));
const isTerminal = computed(() => primaryAction.value.target === null);

function triggerTransition(nextStatus) {
  if (props.disabled || !nextStatus) return;
  emit('transition', { id: props.orderId, status: nextStatus });
}
</script>

<template>
  <div class="status-toggle-group">
    <button
      type="button"
      class="toggle-btn"
      :class="`toggle-btn--${primaryAction.variant}`"
      data-testid="primary-status-btn"
      :disabled="disabled || isTerminal"
      @click="triggerTransition(primaryAction.target)"
    >
      {{ primaryAction.label }}
    </button>

    <button
      v-if="canHold"
      type="button"
      class="toggle-btn toggle-btn--hold"
      data-testid="hold-status-btn"
      :disabled="disabled"
      title="Put order on hold"
      @click="triggerTransition('on_hold')"
    >
      Hold
    </button>

    <button
      v-if="canCancel"
      type="button"
      class="toggle-btn toggle-btn--cancel"
      data-testid="cancel-status-btn"
      :disabled="disabled"
      title="Cancel order"
      @click="triggerTransition('cancelled')"
    >
      Cancel
    </button>
  </div>
</template>

<style scoped>
.status-toggle-group {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  flex-wrap: wrap;
}

.toggle-btn {
  padding: 0.32rem 0.65rem;
  border-radius: 6px;
  font-size: 0.78rem;
  font-weight: 600;
  border: 1px solid transparent;
  cursor: pointer;
  transition: background-color 0.15s ease, border-color 0.15s ease, opacity 0.15s ease;
}

.toggle-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.toggle-btn--start,
.toggle-btn--resume {
  background-color: #0284c7;
  color: #ffffff;
}

.toggle-btn--start:hover:not(:disabled),
.toggle-btn--resume:hover:not(:disabled) {
  background-color: #0369a1;
}

.toggle-btn--complete {
  background-color: #059669;
  color: #ffffff;
}

.toggle-btn--complete:hover:not(:disabled) {
  background-color: #047857;
}

.toggle-btn--hold {
  background-color: #fffbeb;
  color: #b45309;
  border-color: #fcd34d;
}

.toggle-btn--hold:hover:not(:disabled) {
  background-color: #fef3c7;
}

.toggle-btn--cancel {
  background-color: #ffffff;
  color: #64748b;
  border-color: #cbd5e1;
}

.toggle-btn--cancel:hover:not(:disabled) {
  background-color: #fef2f2;
  color: #b91c1c;
  border-color: #fecaca;
}

.toggle-btn--terminal {
  background-color: #f1f5f9;
  color: #64748b;
  border-color: #e2e8f0;
}
</style>
