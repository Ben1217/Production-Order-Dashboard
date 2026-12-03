<script setup>
import { reactive, ref } from 'vue';

defineProps({
  submitting: {
    type: Boolean,
    default: false,
  },
});

const emit = defineEmits(['create']);

function defaultDueDate(daysAhead = 3) {
  const d = new Date(Date.now() + daysAhead * 86_400_000);
  return d.toISOString().slice(0, 10);
}

const WORKSTATION_SUGGESTIONS = [
  'Line A - 5-Axis CNC',
  'Line B - Swiss Lathe',
  'Line C - Stamping',
  'SMT Line 1',
  'Assembly Bay 1',
  'Assembly Bay 2',
  'Finishing Cell 3',
];

const form = reactive({
  order_number: '',
  product_name: '',
  sku: '',
  quantity: 50,
  workstation: 'Line A - 5-Axis CNC',
  priority_tier: 'normal',
  due_date: defaultDueDate(3),
  notes: '',
});

const validationError = ref('');

function resetForm() {
  form.order_number = '';
  form.product_name = '';
  form.sku = '';
  form.quantity = 50;
  form.workstation = 'Line A - 5-Axis CNC';
  form.priority_tier = 'normal';
  form.due_date = defaultDueDate(3);
  form.notes = '';
  validationError.value = '';
}

function handleSubmit() {
  validationError.value = '';

  if (form.product_name.trim().length < 2) {
    validationError.value = 'Product name must be at least 2 characters.';
    return;
  }
  if (form.sku.trim().length < 2) {
    validationError.value = 'SKU must be at least 2 characters.';
    return;
  }
  const qty = Number(form.quantity);
  if (!Number.isInteger(qty) || qty < 1) {
    validationError.value = 'Quantity must be a positive whole number.';
    return;
  }
  if (!form.due_date) {
    validationError.value = 'Please choose a due date.';
    return;
  }

  const payload = {
    product_name: form.product_name.trim(),
    sku: form.sku.trim().toUpperCase(),
    quantity: qty,
    workstation: form.workstation.trim(),
    priority_tier: form.priority_tier,
    due_date: form.due_date,
    notes: form.notes.trim(),
  };

  if (form.order_number.trim()) {
    payload.order_number = form.order_number.trim().toUpperCase();
  }

  emit('create', payload, resetForm);
}
</script>

<template>
  <section class="order-form-card">
    <div class="order-form-card__header">
      <h2>New Production Order</h2>
      <p>Schedule a work order onto the shop-floor queue.</p>
    </div>

    <form class="order-form" @submit.prevent="handleSubmit" novalidate>
      <div v-if="validationError" class="form-alert" role="alert">
        {{ validationError }}
      </div>

      <div class="form-grid">
        <label class="field">
          <span>Product Name *</span>
          <input
            v-model="form.product_name"
            type="text"
            placeholder="e.g. CNC Aluminum Housing"
            required
          />
        </label>

        <label class="field">
          <span>SKU *</span>
          <input
            v-model="form.sku"
            type="text"
            placeholder="e.g. SKU-CNC-402"
            required
          />
        </label>

        <label class="field">
          <span>Order # (Optional)</span>
          <input
            v-model="form.order_number"
            type="text"
            placeholder="Auto-generated if blank"
          />
        </label>

        <label class="field">
          <span>Quantity *</span>
          <input
            v-model.number="form.quantity"
            type="number"
            min="1"
            step="1"
            required
          />
        </label>

        <label class="field">
          <span>Workstation *</span>
          <input
            v-model="form.workstation"
            type="text"
            list="workstation-options"
            required
          />
          <datalist id="workstation-options">
            <option v-for="ws in WORKSTATION_SUGGESTIONS" :key="ws" :value="ws" />
          </datalist>
        </label>

        <label class="field">
          <span>Priority Tier *</span>
          <select v-model="form.priority_tier">
            <option value="low">Low</option>
            <option value="normal">Normal</option>
            <option value="high">High</option>
            <option value="urgent">Urgent</option>
          </select>
        </label>

        <label class="field">
          <span>Due Date *</span>
          <input v-model="form.due_date" type="date" required />
        </label>

        <label class="field field--full">
          <span>Shop-Floor Notes</span>
          <textarea
            v-model="form.notes"
            rows="2"
            maxlength="500"
            placeholder="Tooling, QA tolerance, or packaging instructions..."
          ></textarea>
        </label>
      </div>

      <div class="form-actions">
        <button type="button" class="btn-secondary" :disabled="submitting" @click="resetForm">
          Clear
        </button>
        <button type="submit" class="btn-primary" :disabled="submitting">
          {{ submitting ? 'Creating...' : 'Create Order' }}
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
  color: #64748b;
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
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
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

.field span {
  font-size: 0.78rem;
  font-weight: 600;
  color: #334155;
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
  outline: 2px solid #0284c7;
  outline-offset: -1px;
  border-color: #0284c7;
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
