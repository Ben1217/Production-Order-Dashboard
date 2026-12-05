<script setup>
import { computed, nextTick, reactive, ref, useId, watch } from 'vue';
import { ORDER_FIELD_RULES as RULES } from '../constants/orderFieldRules.js';
import { DEFAULT_PRIORITY_TIER, PRIORITY_TIER_OPTIONS } from '../constants/priorityTiers.js';
import {
  ORDER_FORM_FIELDS,
  addDaysUtcIso,
  buildOrderChanges,
  buildOrderPayload,
  isPastDueDate,
  mapServerErrorToFields,
  validateOrderForm,
} from '../utils/orderForm.js';

/**
 * Creates a production order, or, given `order`, edits it: the fields start from the saved
 * order and `save` carries only the fields that changed.
 */
const props = defineProps({
  submitting: {
    type: Boolean,
    default: false,
  },
  /** The API error from the last create or save attempt; its messages are shown beside the fields. */
  serverError: {
    type: Object,
    default: null,
  },
  /** The order being edited; null to create a new one. */
  order: {
    type: Object,
    default: null,
  },
  /** The level of the form's title (2 = h2), so it fits the outline of the page around it. */
  headingLevel: {
    type: Number,
    default: 2,
    validator: (level) => Number.isInteger(level) && level >= 2 && level <= 6,
  },
});

const emit = defineEmits(['create', 'save', 'cancel']);

const isEditing = computed(() => props.order !== null);

const WORKSTATION_SUGGESTIONS = [
  'Line A - 5-Axis CNC',
  'Line B - Swiss Lathe',
  'Line C - Stamping',
  'SMT Line 1',
  'Assembly Bay 1',
  'Assembly Bay 2',
  'Finishing Cell 3',
];
const DEFAULT_QUANTITY = 50;
const DEFAULT_LEAD_TIME_DAYS = 3;

function createInitialForm() {
  if (props.order) {
    const { order } = props;
    return {
      order_number: order.order_number,
      product_name: order.product_name,
      sku: order.sku ?? '',
      quantity: order.quantity,
      workstation: order.workstation ?? '',
      priority_tier: order.priority_tier,
      due_date: order.due_date,
      notes: order.notes ?? '',
    };
  }
  return {
    order_number: '',
    product_name: '',
    sku: '',
    quantity: DEFAULT_QUANTITY,
    // Optional: left blank so an order is never assigned to a station nobody chose.
    workstation: '',
    priority_tier: DEFAULT_PRIORITY_TIER,
    due_date: addDaysUtcIso(DEFAULT_LEAD_TIME_DAYS),
    notes: '',
  };
}

const idPrefix = useId();
const headingId = `${idPrefix}-heading`;
const ids = Object.fromEntries(ORDER_FORM_FIELDS.map((field) => [field, `${idPrefix}-${field}`]));
const workstationListId = `${idPrefix}-workstations`;
const orderNumberHintId = `${idPrefix}-order-number-hint`;
const plannerPriorityHintId = `${idPrefix}-planner-priority-hint`;
const dueDateHintId = `${idPrefix}-due-date-hint`;
const notesCountId = `${idPrefix}-notes-count`;

const formRef = ref(null);
const form = reactive(createInitialForm());
const fieldErrors = ref({});
const formError = ref('');

const dueDateIsPast = computed(() => isPastDueDate(form.due_date));

function errorId(field) {
  return `${ids[field]}-error`;
}

/** aria-describedby value: optional hint ids, then the field's error message if it has one. */
function describedBy(field, ...hintIds) {
  const parts = [...hintIds, fieldErrors.value[field] ? errorId(field) : null].filter(Boolean);
  return parts.length > 0 ? parts.join(' ') : undefined;
}

function invalidAttr(field) {
  return fieldErrors.value[field] ? 'true' : undefined;
}

function clearFieldError(field) {
  if (!fieldErrors.value[field]) return;
  fieldErrors.value = Object.fromEntries(
    Object.entries(fieldErrors.value).filter(([key]) => key !== field),
  );
}

function focusField(field) {
  formRef.value?.elements.namedItem(field)?.focus();
}

async function focusFirstInvalidField() {
  const firstInvalid = ORDER_FORM_FIELDS.find((field) => fieldErrors.value[field]);
  if (!firstInvalid) return;
  await nextTick();
  focusField(firstInvalid);
}

function focusFirstField() {
  focusField(ORDER_FORM_FIELDS[0]);
}

function reset() {
  Object.assign(form, createInitialForm());
  fieldErrors.value = {};
  formError.value = '';
}

function handleClear() {
  reset();
  focusFirstField();
}

function handleSubmit() {
  formError.value = '';
  // An edit cannot plan fewer units than have already been made.
  const minQuantity = isEditing.value ? (props.order.completed_quantity ?? 0) : 0;
  fieldErrors.value = validateOrderForm(form, { minQuantity });
  if (Object.keys(fieldErrors.value).length > 0) {
    focusFirstInvalidField();
    return;
  }
  if (!isEditing.value) {
    emit('create', buildOrderPayload(form));
    return;
  }
  const changes = buildOrderChanges(form, props.order);
  if (Object.keys(changes).length === 0) {
    formError.value = 'Nothing has changed yet.';
    return;
  }
  emit('save', changes);
}

const headingText = computed(() =>
  isEditing.value ? `Edit order ${props.order.order_number}` : 'New production order',
);

const submitLabel = computed(() => {
  if (isEditing.value) return props.submitting ? 'Saving...' : 'Save changes';
  return props.submitting ? 'Creating...' : 'Create order';
});

watch(
  () => props.serverError,
  (error) => {
    if (!error) return;
    const mapped = mapServerErrorToFields(error, {
      fallbackMessage: isEditing.value ? 'The changes were not saved.' : undefined,
    });
    fieldErrors.value = mapped.fieldErrors;
    formError.value = mapped.formError ?? '';
    focusFirstInvalidField();
  },
);

defineExpose({ reset, focusFirstField });
</script>

<template>
  <section class="order-form-card card" :aria-labelledby="headingId">
    <div class="order-form-card__header">
      <component :is="`h${headingLevel}`" :id="headingId" class="section-title">{{ headingText }}</component>
      <p v-if="isEditing">
        Change any field, then save. The order number stays the same. Required fields are marked
        <span class="required-mark">*</span>.
      </p>
      <p v-else>
        Schedule a work order onto the shop-floor queue. Required fields are marked
        <span class="required-mark">*</span>.
      </p>
    </div>

    <!-- Fields stay in ORDER_FORM_FIELDS order, so "first invalid field" is also the first on screen. -->
    <form ref="formRef" class="order-form" novalidate @submit.prevent="handleSubmit">
      <div v-if="formError" class="form-alert" role="alert" data-testid="form-error">
        {{ formError }}
      </div>

      <fieldset class="form-group">
        <legend class="form-group__legend">Order details</legend>
        <div class="form-grid">
          <div class="field">
            <label :for="ids.product_name" class="field-label">
              Product name <span class="required-mark" aria-hidden="true">*</span>
            </label>
            <input
              :id="ids.product_name"
              v-model="form.product_name"
              name="product_name"
              type="text"
              class="input"
              autocomplete="off"
              required
              :maxlength="RULES.productName.max"
              :aria-invalid="invalidAttr('product_name')"
              :aria-describedby="describedBy('product_name')"
              placeholder="e.g. CNC Aluminum Housing"
              @input="clearFieldError('product_name')"
            />
            <p v-if="fieldErrors.product_name" :id="errorId('product_name')" class="field-error">
              {{ fieldErrors.product_name }}
            </p>
          </div>

          <div class="field">
            <label :for="ids.sku" class="field-label">SKU (product code)</label>
            <input
              :id="ids.sku"
              v-model="form.sku"
              name="sku"
              type="text"
              class="input input--code"
              autocomplete="off"
              :maxlength="RULES.sku.max"
              :aria-invalid="invalidAttr('sku')"
              :aria-describedby="describedBy('sku')"
              placeholder="e.g. SKU-CNC-402"
              @input="clearFieldError('sku')"
            />
            <p v-if="fieldErrors.sku" :id="errorId('sku')" class="field-error">
              {{ fieldErrors.sku }}
            </p>
          </div>

          <div v-if="!isEditing" class="field">
            <label :for="ids.order_number" class="field-label">Order number</label>
            <input
              :id="ids.order_number"
              v-model="form.order_number"
              name="order_number"
              type="text"
              class="input input--code"
              autocomplete="off"
              :maxlength="RULES.orderNumber.max"
              :aria-invalid="invalidAttr('order_number')"
              :aria-describedby="describedBy('order_number', orderNumberHintId)"
              placeholder="e.g. PO-2026-2001"
              @input="clearFieldError('order_number')"
            />
            <p :id="orderNumberHintId" class="field-hint">Optional. Leave blank to generate one.</p>
            <p v-if="fieldErrors.order_number" :id="errorId('order_number')" class="field-error">
              {{ fieldErrors.order_number }}
            </p>
          </div>

          <div class="field">
            <label :for="ids.quantity" class="field-label">
              Quantity <span class="required-mark" aria-hidden="true">*</span>
            </label>
            <input
              :id="ids.quantity"
              v-model.number="form.quantity"
              name="quantity"
              type="number"
              class="input"
              inputmode="numeric"
              required
              step="1"
              :min="RULES.quantity.min"
              :max="RULES.quantity.max"
              :aria-invalid="invalidAttr('quantity')"
              :aria-describedby="describedBy('quantity')"
              @input="clearFieldError('quantity')"
            />
            <p v-if="fieldErrors.quantity" :id="errorId('quantity')" class="field-error">
              {{ fieldErrors.quantity }}
            </p>
          </div>
        </div>
      </fieldset>

      <fieldset class="form-group">
        <legend class="form-group__legend">Scheduling</legend>
        <div class="form-grid">
          <div class="field">
            <label :for="ids.workstation" class="field-label">Workstation</label>
            <input
              :id="ids.workstation"
              v-model="form.workstation"
              name="workstation"
              type="text"
              class="input"
              autocomplete="off"
              :list="workstationListId"
              placeholder="Choose or type a station"
              :maxlength="RULES.workstation.max"
              :aria-invalid="invalidAttr('workstation')"
              :aria-describedby="describedBy('workstation')"
              @input="clearFieldError('workstation')"
            />
            <datalist :id="workstationListId">
              <option v-for="workstation in WORKSTATION_SUGGESTIONS" :key="workstation" :value="workstation" />
            </datalist>
            <p v-if="fieldErrors.workstation" :id="errorId('workstation')" class="field-error">
              {{ fieldErrors.workstation }}
            </p>
          </div>

          <div class="field">
            <label :for="ids.priority_tier" class="field-label">
              Planner priority <span class="required-mark" aria-hidden="true">*</span>
            </label>
            <select
              :id="ids.priority_tier"
              v-model="form.priority_tier"
              name="priority_tier"
              class="input"
              required
              :aria-invalid="invalidAttr('priority_tier')"
              :aria-describedby="describedBy('priority_tier', plannerPriorityHintId)"
              @change="clearFieldError('priority_tier')"
            >
              <option v-for="tier in PRIORITY_TIER_OPTIONS" :key="tier.value" :value="tier.value">
                {{ tier.label }}
              </option>
            </select>
            <p :id="plannerPriorityHintId" class="field-hint">
              How urgent this order is. It is combined with the due date, quantity and status to
              rank orders.
            </p>
            <p v-if="fieldErrors.priority_tier" :id="errorId('priority_tier')" class="field-error">
              {{ fieldErrors.priority_tier }}
            </p>
          </div>

          <div class="field">
            <label :for="ids.due_date" class="field-label">
              Due date <span class="required-mark" aria-hidden="true">*</span>
            </label>
            <input
              :id="ids.due_date"
              v-model="form.due_date"
              name="due_date"
              type="date"
              class="input"
              required
              :aria-invalid="invalidAttr('due_date')"
              :aria-describedby="describedBy('due_date', dueDateIsPast ? dueDateHintId : null)"
              @input="clearFieldError('due_date')"
            />
            <p
              v-if="dueDateIsPast"
              :id="dueDateHintId"
              class="field-hint field-hint--warning"
              data-testid="past-due-hint"
            >
              This date has passed, so the order will start out overdue.
            </p>
            <p v-if="fieldErrors.due_date" :id="errorId('due_date')" class="field-error">
              {{ fieldErrors.due_date }}
            </p>
          </div>
        </div>
      </fieldset>

      <div class="field">
        <label :for="ids.notes" class="field-label">Shop-floor notes</label>
        <textarea
          :id="ids.notes"
          v-model="form.notes"
          name="notes"
          class="input"
          rows="2"
          :maxlength="RULES.notes.max"
          :aria-invalid="invalidAttr('notes')"
          :aria-describedby="describedBy('notes', notesCountId)"
          placeholder="Tooling, QA tolerance, or packaging instructions..."
          @input="clearFieldError('notes')"
        ></textarea>
        <p :id="notesCountId" class="field-hint">
          {{ form.notes.length }} / {{ RULES.notes.max }} characters
        </p>
        <p v-if="fieldErrors.notes" :id="errorId('notes')" class="field-error">
          {{ fieldErrors.notes }}
        </p>
      </div>

      <div class="form-actions">
        <button
          v-if="isEditing"
          type="button"
          class="btn btn--secondary"
          :disabled="submitting"
          @click="emit('cancel')"
        >
          Cancel
        </button>
        <button v-else type="button" class="btn btn--secondary" :disabled="submitting" @click="handleClear">
          Clear
        </button>
        <button type="submit" class="btn btn--primary" :disabled="submitting">
          {{ submitLabel }}
        </button>
      </div>
    </form>
  </section>
</template>

<style scoped>
.order-form-card {
  padding: var(--space-6);
}

.order-form-card__header p {
  margin: var(--space-1) 0 var(--space-5);
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
}

.order-form {
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
}

.form-alert {
  padding: var(--space-3);
  background-color: var(--color-danger-soft);
  color: var(--color-danger);
  border: 1px solid var(--color-danger-border);
  border-radius: var(--radius-sm);
  font-size: var(--text-sm);
}

.form-group {
  margin: 0;
  padding: 0;
  border: 0;
  min-width: 0;
}

.form-group__legend {
  padding: 0;
  margin-bottom: var(--space-3);
  font-size: var(--text-sm);
  font-weight: 700;
  color: var(--color-text-secondary);
}

.form-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(13rem, 1fr));
  gap: var(--space-4);
}

.field {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}

.required-mark {
  color: var(--color-danger);
}

.input--code {
  text-transform: uppercase;
}

.input--code::placeholder {
  text-transform: none;
}

.field-hint,
.field-error {
  margin: 0;
  font-size: var(--text-sm);
}

.field-hint {
  color: var(--color-text-secondary);
}

.field-hint--warning {
  color: var(--color-warning);
  font-weight: 600;
}

.field-error {
  color: var(--color-danger);
  font-weight: 600;
}

.form-actions {
  display: flex;
  justify-content: flex-end;
  gap: var(--space-3);
  padding-top: var(--space-4);
  border-top: 1px solid var(--color-border);
}

@media (max-width: 480px) {
  .order-form-card {
    padding: var(--space-4);
  }

  .form-actions .btn {
    flex: 1;
  }
}
</style>
