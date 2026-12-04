<script setup>
import { computed } from 'vue';
import { findStatusOption } from '../constants/orderStatuses.js';

/**
 * The actions for one order row, in two groups:
 *   1. workflow: the next step (Start, Resume or Complete) and Hold;
 *   2. destructive: Cancel order, plus whatever the parent puts in the slot (Delete).
 * Cancelling is only requested here; the parent asks the user to confirm it.
 */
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

const emit = defineEmits(['transition', 'request-cancel']);

function primaryLabelFor(status, target) {
  if (target === 'in_progress') return status === 'on_hold' ? 'Resume' : 'Start';
  if (target === 'completed') return 'Complete';
  return findStatusOption(target)?.label ?? target;
}

/** The next step, or null for closed orders (their status badge already says so). */
const primaryAction = computed(() => {
  const target = props.primaryNextStatus;
  if (!target) return null;
  return {
    target,
    label: primaryLabelFor(props.status, target),
    buttonClass: target === 'completed' ? 'btn--success' : 'btn--primary',
  };
});

const canHold = computed(() => props.allowedTransitions.includes('on_hold'));
const canCancel = computed(() => props.allowedTransitions.includes('cancelled'));

function triggerTransition(nextStatus) {
  if (props.disabled || !nextStatus) return;
  emit('transition', { id: props.orderId, status: nextStatus });
}

function requestCancel() {
  if (props.disabled) return;
  emit('request-cancel', { id: props.orderId });
}
</script>

<template>
  <div class="row-actions">
    <div v-if="primaryAction || canHold" class="row-actions__group">
      <button
        v-if="primaryAction"
        type="button"
        class="btn btn--sm"
        :class="primaryAction.buttonClass"
        data-testid="primary-status-btn"
        :aria-label="`${primaryAction.label} order ${orderNumber}`"
        :disabled="disabled"
        @click="triggerTransition(primaryAction.target)"
      >
        {{ primaryAction.label }}
      </button>

      <button
        v-if="canHold"
        type="button"
        class="btn btn--sm btn--secondary"
        data-testid="hold-status-btn"
        :aria-label="`Hold order ${orderNumber}`"
        :disabled="disabled"
        title="Put this order on hold"
        @click="triggerTransition('on_hold')"
      >
        Hold
      </button>
    </div>

    <div class="row-actions__group">
      <button
        v-if="canCancel"
        type="button"
        class="btn btn--sm btn--danger-quiet"
        data-testid="cancel-status-btn"
        :aria-label="`Cancel order ${orderNumber}`"
        :disabled="disabled"
        title="Cancel this order. It cannot be reopened."
        @click="requestCancel"
      >
        Cancel order
      </button>
      <slot />
    </div>
  </div>
</template>

<style scoped>
.row-actions {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--space-2);
}

.row-actions__group {
  display: flex;
  gap: var(--space-2);
}

/* Card layout (keep in step with the 1023px breakpoint in OrderTable.vue):
   workflow actions on the left, destructive ones on the right, 40px tall for touch. */
@media (max-width: 1023px) {
  .row-actions {
    flex-direction: row;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    width: 100%;
  }

  .row-actions__group:last-child {
    margin-left: auto;
  }

  .row-actions :deep(.btn) {
    min-height: var(--control-height);
  }
}
</style>
