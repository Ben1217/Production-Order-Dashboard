<script setup>
import { computed } from 'vue';

/**
 * A production meter: units made against units planned. The fill is the data blue on a
 * lighter track of the same hue; the percentage is printed beside it, so the value never
 * depends on colour.
 */
const props = defineProps({
  completed: {
    type: Number,
    required: true,
  },
  planned: {
    type: Number,
    required: true,
  },
  label: {
    type: String,
    default: 'Production progress',
  },
  /** `sm` (4px) for table rows, `md` (8px) elsewhere. */
  size: {
    type: String,
    default: 'md',
    validator: (value) => ['sm', 'md'].includes(value),
  },
  showValue: {
    type: Boolean,
    default: true,
  },
});

const numberFormat = new Intl.NumberFormat('en-US');

// Rounded down, like the API's progress_percent: 100% only when every unit is made.
const percent = computed(() =>
  props.planned > 0 ? Math.min(100, Math.max(0, Math.floor((props.completed * 100) / props.planned))) : 0,
);

const valueText = computed(
  () => `${numberFormat.format(props.completed)} of ${numberFormat.format(props.planned)} units (${percent.value}%)`,
);
</script>

<template>
  <div class="progress" :class="`progress--${size}`">
    <div
      class="progress__track"
      role="progressbar"
      :aria-label="label"
      aria-valuemin="0"
      :aria-valuemax="planned"
      :aria-valuenow="completed"
      :aria-valuetext="valueText"
    >
      <div class="progress__fill" :style="{ width: `${percent}%` }"></div>
    </div>
    <span v-if="showValue" class="progress__value">{{ percent }}%</span>
  </div>
</template>

<style scoped>
.progress {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
}

.progress__track {
  flex: 1;
  min-width: 3rem;
  overflow: hidden;
  border-radius: var(--radius-pill);
  background-color: var(--color-data-track);
}

.progress--md .progress__track {
  height: 8px;
}

.progress--sm .progress__track {
  height: 4px;
}

.progress__fill {
  height: 100%;
  border-radius: var(--radius-pill);
  background-color: var(--color-data);
}

.progress__value {
  flex-shrink: 0;
  min-width: 2.75em;
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-text-secondary);
  font-variant-numeric: tabular-nums;
  text-align: right;
}

.progress--sm .progress__value {
  font-size: var(--text-xs);
}

/* Windows high contrast: keep the fill visible as a solid block. */
@media (forced-colors: active) {
  .progress__track {
    border: 1px solid CanvasText;
  }

  .progress__fill {
    background-color: Highlight;
  }
}
</style>
