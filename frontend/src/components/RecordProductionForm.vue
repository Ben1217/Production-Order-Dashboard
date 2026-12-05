<script setup>
import { ref, useId, watch } from 'vue';
import { mapServerErrorToFields, validateProducedQuantity } from '../utils/orderForm.js';

/**
 * Records how many units of a started order have been made so far (a running total, not
 * an increment). The API re-checks the count against the planned quantity.
 */
const props = defineProps({
  /** The order: `quantity` (planned) and `completed_quantity` (recorded so far). */
  order: {
    type: Object,
    required: true,
  },
  submitting: {
    type: Boolean,
    default: false,
  },
  /** The API error from the last save; shown beside the field or above the form. */
  serverError: {
    type: Object,
    default: null,
  },
});

const emit = defineEmits(['record']);

const FIELD = 'completed_quantity';
const numberFormat = new Intl.NumberFormat('en-US');

const inputId = useId();
const errorId = `${inputId}-error`;
const hintId = `${inputId}-hint`;

const produced = ref(props.order.completed_quantity);
const fieldError = ref('');
const formError = ref('');
const inputRef = ref(null);

// After a save (or a reload) the recorded count is the new starting point.
watch(
  () => props.order.completed_quantity,
  (count) => {
    produced.value = count;
    fieldError.value = '';
    formError.value = '';
  },
);

watch(
  () => props.serverError,
  (error) => {
    if (!error) return;
    const mapped = mapServerErrorToFields(error, {
      fields: [FIELD],
      fallbackMessage: 'The produced count was not saved.',
    });
    fieldError.value = mapped.fieldErrors[FIELD] ?? '';
    formError.value = mapped.formError ?? '';
    if (fieldError.value) inputRef.value?.focus();
  },
);

function handleSubmit() {
  formError.value = '';
  fieldError.value = validateProducedQuantity(produced.value, props.order.quantity) ?? '';
  if (fieldError.value) {
    inputRef.value?.focus();
    return;
  }
  const count = Number(produced.value);
  if (count === props.order.completed_quantity) {
    formError.value = 'That is already the recorded count. Enter the new total.';
    return;
  }
  emit('record', count);
}
</script>

<template>
  <form class="record-form" novalidate @submit.prevent="handleSubmit">
    <p v-if="formError" class="record-form__alert" role="alert">{{ formError }}</p>
    <div class="record-form__row">
      <div class="record-form__field">
        <label :for="inputId" class="field-label">Units produced so far</label>
        <div class="record-form__input-row">
          <input
            :id="inputId"
            ref="inputRef"
            v-model="produced"
            :name="FIELD"
            type="number"
            class="input"
            inputmode="numeric"
            step="1"
            min="0"
            :max="order.quantity"
            :aria-invalid="fieldError ? 'true' : undefined"
            :aria-describedby="fieldError ? `${hintId} ${errorId}` : hintId"
            @input="fieldError = ''"
          />
          <span :id="hintId" class="record-form__hint">of {{ numberFormat.format(order.quantity) }} planned</span>
        </div>
      </div>
      <button type="submit" class="btn btn--primary" :disabled="submitting">
        {{ submitting ? 'Saving...' : 'Save progress' }}
      </button>
    </div>
    <p v-if="fieldError" :id="errorId" class="record-form__error">{{ fieldError }}</p>
  </form>
</template>

<style scoped>
.record-form {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.record-form__alert {
  margin: 0;
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-sm);
  background-color: var(--color-danger-soft);
  border: 1px solid var(--color-danger-border);
  color: var(--color-danger);
  font-size: var(--text-sm);
}

.record-form__row {
  display: flex;
  align-items: flex-end;
  flex-wrap: wrap;
  gap: var(--space-3);
}

.record-form__field {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  flex: 1;
  min-width: 12rem;
}

.record-form__input-row {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.record-form__input-row .input {
  max-width: 9rem;
}

.record-form__hint {
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
  white-space: nowrap;
}

.record-form__error {
  margin: 0;
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-danger);
}
</style>
