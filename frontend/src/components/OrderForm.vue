<script setup>
import { computed, nextTick, reactive, ref, useId, watch } from 'vue';
import { ORDER_FIELD_RULES as RULES } from '../constants/orderFieldRules.js';
import { DEFAULT_PRIORITY_TIER, PRIORITY_TIER_OPTIONS } from '../constants/priorityTiers.js';
import {
  ORDER_FORM_FIELDS,
  addDaysUtcIso,
  buildOrderPayload,
  isPastDueDate,
  mapServerErrorToFields,
  validateOrderForm,
} from '../utils/orderForm.js';

const props = defineProps({
  submitting: {
    type: Boolean,
    default: false,
  },
  /** The API error from the last create attempt; its messages are shown beside the fields. */
  serverError: {
    type: Object,
    default: null,
  },
});

const emit = defineEmits(['create']);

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
  fieldErrors.value = validateOrderForm(form);
  if (Object.keys(fieldErrors.value).length > 0) {
    focusFirstInvalidField();
    return;
  }
  emit('create', buildOrderPayload(form));
}

watch(
  () => props.serverError,
  (error) => {
    if (!error) return;
    const mapped = mapServerErrorToFields(error);
    fieldErrors.value = mapped.fieldErrors;
    formError.value = mapped.formError ?? '';
    focusFirstInvalidField();
  },
);

defineExpose({ reset, focusFirstField });
</script>

<template>
  <section class="order-form-card" :aria-labelledby="headingId">
    <div class="order-form-card__header">
      <h2 :id="headingId">New production order</h2>
      <p>
        Schedule a work order onto the shop-floor queue. Required fields are marked
        <span class="required-mark">*</span>.
      </p>
    </div>

    <form ref="formRef" class="order-form" novalidate @submit.prevent="handleSubmit">
      <div v-if="formError" class="form-alert" role="alert" data-testid="form-error">
        {{ formError }}
      </div>

      <div class="form-grid">
        <div class="field">
          <label :for="ids.product_name">
            Product name <span class="required-mark" aria-hidden="true">*</span>
          </label>
          <input
            :id="ids.product_name"
            v-model="form.product_name"
            name="product_name"
            type="text"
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
          <label :for="ids.sku">SKU</label>
          <input
            :id="ids.sku"
            v-model="form.sku"
            name="sku"
            type="text"
            class="input--code"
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

        <div class="field">
          <label :for="ids.order_number">Order number</label>
          <input
            :id="ids.order_number"
            v-model="form.order_number"
            name="order_number"
            type="text"
            class="input--code"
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
          <label :for="ids.quantity">
            Quantity <span class="required-mark" aria-hidden="true">*</span>
          </label>
          <input
            :id="ids.quantity"
            v-model.number="form.quantity"
            name="quantity"
            type="number"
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

        <div class="field">
          <label :for="ids.workstation">Workstation</label>
          <input
            :id="ids.workstation"
            v-model="form.workstation"
            name="workstation"
            type="text"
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
          <label :for="ids.priority_tier">
            Priority tier <span class="required-mark" aria-hidden="true">*</span>
          </label>
          <select
            :id="ids.priority_tier"
            v-model="form.priority_tier"
            name="priority_tier"
            required
            :aria-invalid="invalidAttr('priority_tier')"
            :aria-describedby="describedBy('priority_tier')"
            @change="clearFieldError('priority_tier')"
          >
            <option v-for="tier in PRIORITY_TIER_OPTIONS" :key="tier.value" :value="tier.value">
              {{ tier.label }}
            </option>
          </select>
          <p v-if="fieldErrors.priority_tier" :id="errorId('priority_tier')" class="field-error">
            {{ fieldErrors.priority_tier }}
          </p>
        </div>

        <div class="field">
          <label :for="ids.due_date">
            Due date <span class="required-mark" aria-hidden="true">*</span>
          </label>
          <input
            :id="ids.due_date"
            v-model="form.due_date"
            name="due_date"
            type="date"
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

        <div class="field field--full">
          <label :for="ids.notes">Shop-floor notes</label>
          <textarea
            :id="ids.notes"
            v-model="form.notes"
            name="notes"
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
      </div>

      <div class="form-actions">
        <button type="button" class="btn-secondary" :disabled="submitting" @click="handleClear">
          Clear
        </button>
        <button type="submit" class="btn-primary" :disabled="submitting">
          {{ submitting ? 'Creating...' : 'Create order' }}
        </button>
      </div>
    </form>
  </section>
</template>

<style scoped>
.order-form-card {
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 12px;
  padding: 1.25rem;
  box-shadow: 0 1px 3px rgba(15, 23, 42, 0.05);
}

.order-form-card__header h2 {
  margin: 0;
  font-size: 1.05rem;
  color: #0f172a;
}

.order-form-card__header p {
  margin: 0.25rem 0 1rem;
  font-size: 0.85rem;
  color: #475569;
}

.form-alert {
  background: #fef2f2;
  color: #b91c1c;
  border: 1px solid #fecaca;
  border-radius: 8px;
  padding: 0.6rem 0.75rem;
  font-size: 0.85rem;
  margin-bottom: 0.9rem;
}

.form-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 0.85rem;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
}

.field--full {
  grid-column: 1 / -1;
}

.field label {
  font-size: 0.78rem;
  font-weight: 600;
  color: #334155;
}

.required-mark {
  color: #b91c1c;
}

.field input,
.field select,
.field textarea {
  padding: 0.5rem 0.65rem;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  font-size: 0.88rem;
  font-family: inherit;
  color: #0f172a;
  background-color: #ffffff;
}

.field input:focus,
.field select:focus,
.field textarea:focus {
  outline: 2px solid #0369a1;
  outline-offset: -1px;
  border-color: #0369a1;
}

.field [aria-invalid='true'] {
  border-color: #dc2626;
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
  font-size: 0.76rem;
}

.field-hint {
  color: #475569;
}

.field-hint--warning {
  color: #b45309;
  font-weight: 600;
}

.field-error {
  color: #b91c1c;
  font-weight: 600;
}

.form-actions {
  display: flex;
  justify-content: flex-end;
  gap: 0.65rem;
  margin-top: 1rem;
}

.btn-primary,
.btn-secondary {
  padding: 0.52rem 1rem;
  border-radius: 8px;
  font-size: 0.86rem;
  font-weight: 600;
  cursor: pointer;
  border: 1px solid transparent;
}

.btn-primary {
  background-color: #0f172a;
  color: #ffffff;
}

.btn-primary:hover:not(:disabled) {
  background-color: #1e293b;
}

.btn-secondary {
  background-color: #f8fafc;
  color: #334155;
  border-color: #cbd5e1;
}

.btn-primary:disabled,
.btn-secondary:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}
</style>
