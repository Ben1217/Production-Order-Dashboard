<script setup>
import { computed } from 'vue';
import { findStatusOption } from '../constants/orderStatuses.js';

const props = defineProps({
  orderId: {
    type: Number,
    required: true,
  },
  orderNumber: {
    type: String,
    required: true,
  },
  status: {
    type: String,
    required: true,
  },
  /** From the API (`allowed_transitions`); the server owns the transition rules. */
  allowedTransitions: {
    type: Array,
    default: () => [],
  },
  /** From the API (`primary_next_status`); null for completed and cancelled orders. */
  primaryNextStatus: {
    type: String,
    default: null,
  },
  disabled: {
    type: Boolean,
    default: false,
  },
});

const emit = defineEmits(['transition']);

const TERMINAL_LABELS = {
  completed: 'Done',
  cancelled: 'Cancelled',
};

function primaryLabelFor(status, target) {
  if (target === 'in_progress') return status === 'on_hold' ? 'Resume' : 'Start';
  if (target === 'completed') return 'Complete';
  return findStatusOption(target)?.label ?? target;
}

const primaryAction = computed(() => {
  const target = props.primaryNextStatus;
  if (!target) {
    return { target: null, label: TERMINAL_LABELS[props.status] ?? 'Closed', variant: 'terminal' };
  }
  return {
    target,
    label: primaryLabelFor(props.status, target),
    variant: target === 'completed' ? 'complete' : 'start',
  };
});

const canHold = computed(() => props.allowedTransitions.includes('on_hold'));
const canCancel = computed(() => props.allowedTransitions.includes('cancelled'));
const isTerminal = computed(() => primaryAction.value.target === null);

function triggerTransition(nextStatus) {
  if (props.disabled || !nextStatus) return;
  emit('transition', { id: props.orderId, status: nextStatus });
}

function confirmCancel() {
  const confirmed = window.confirm(
    `Cancel order ${props.orderNumber}? A cancelled order cannot be reopened.`,
  );
  if (confirmed) {
    triggerTransition('cancelled');
  }
}
</script>

<template>
  <div class="status-toggle-group">
    <button
      type="button"
      class="toggle-btn"
      :class="`toggle-btn--${primaryAction.variant}`"
      data-testid="primary-status-btn"
      :aria-label="isTerminal ? undefined : `${primaryAction.label} order ${orderNumber}`"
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
      :aria-label="`Hold order ${orderNumber}`"
      :disabled="disabled"
      title="Put this order on hold"
      @click="triggerTransition('on_hold')"
    >
      Hold
    </button>

    <button
      v-if="canCancel"
      type="button"
      class="toggle-btn toggle-btn--cancel"
      data-testid="cancel-status-btn"
      :aria-label="`Cancel order ${orderNumber}`"
      :disabled="disabled"
      title="Cancel this order"
      @click="confirmCancel"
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

/* White text on these backgrounds meets the WCAG AA 4.5:1 contrast ratio. */
.toggle-btn--start {
  background-color: #0369a1;
  color: #ffffff;
}

.toggle-btn--start:hover:not(:disabled) {
  background-color: #075985;
}

.toggle-btn--complete {
  background-color: #047857;
  color: #ffffff;
}

.toggle-btn--complete:hover:not(:disabled) {
  background-color: #065f46;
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
