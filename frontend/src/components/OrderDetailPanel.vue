<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId } from 'vue';
import ActivityTimeline from './ActivityTimeline.vue';
import OrderForm from './OrderForm.vue';
import PriorityBreakdown from './PriorityBreakdown.vue';
import ProgressBar from './ProgressBar.vue';
import RecordProductionForm from './RecordProductionForm.vue';
import StatusBadge from './StatusBadge.vue';
import { ACTIVE_STATUSES, findStatusOption } from '../constants/orderStatuses.js';
import { priorityBandLabel } from '../constants/priorityBands.js';
import { PRIORITY_TIER_OPTIONS } from '../constants/priorityTiers.js';
import { useOrderDetailStore } from '../stores/orderDetail.js';
import { formatActivityTime } from '../utils/activity.js';
import { formatDisplayDate, formatDueHint } from '../utils/formatDate.js';

/**
 * The open order in a modal side panel: its progress (and recording produced units), every
 * detail (and editing them with the order form), why it has its priority score, and its
 * history. It shows the order detail store; the parent mounts it while an order is open.
 * Focus moves into the panel on opening, stays there, and returns to the opener on closing.
 */
const detail = useOrderDetailStore();

const headingId = useId();
const productionHeadingId = useId();
const detailsHeadingId = useId();
const priorityHeadingId = useId();
const historyHeadingId = useId();

const dialogRef = ref(null);
const closeButtonRef = ref(null);
const editButtonRef = ref(null);
const orderFormRef = ref(null);

const editing = ref(false);
const editError = ref(null);
const recordError = ref(null);
/** The outcome of the last save, announced politely. */
const statusMessage = ref('');

const numberFormat = new Intl.NumberFormat('en-US');
const format = (value) => numberFormat.format(value);

const order = computed(() => detail.order);
const isTerminal = computed(() => order.value !== null && !ACTIVE_STATUSES.includes(order.value.status));
const canRecord = computed(() => order.value !== null && !isTerminal.value && Boolean(order.value.started_at));

const terminalNote = computed(() => {
  const label = findStatusOption(order.value?.status)?.label ?? 'Closed';
  return `${label} orders can no longer be changed.`;
});

const productionSummary = computed(() => {
  const { quantity, completed_quantity: produced } = order.value;
  return `${format(produced)} of ${format(quantity)} units produced · ${format(quantity - produced)} still to make`;
});

function formatMoment(isoTimestamp) {
  return isoTimestamp ? formatActivityTime(isoTimestamp) : 'Not yet';
}

const detailRows = computed(() => {
  const current = order.value;
  const tier = PRIORITY_TIER_OPTIONS.find((option) => option.value === current.priority_tier)?.label;
  const dueDate = formatDisplayDate(current.due_date);
  return [
    { term: 'Product', value: current.product_name },
    { term: 'SKU', value: current.sku || 'None' },
    { term: 'Workstation', value: current.workstation || 'Unassigned' },
    { term: 'Planner priority', value: tier ?? current.priority_tier },
    { term: 'Due date', value: isTerminal.value ? dueDate : `${dueDate} · ${formatDueHint(current)}` },
    { term: 'Priority score', value: `${current.priority_score} · ${priorityBandLabel(current.priority_band)}` },
    { term: 'Started', value: formatMoment(current.started_at) },
    { term: 'Completed', value: formatMoment(current.completed_at) },
    { term: 'Created', value: formatMoment(current.created_at) },
    { term: 'Last updated', value: formatMoment(current.updated_at) },
    { term: 'Notes', value: current.notes || 'None', multiline: true },
  ];
});

async function startEditing() {
  statusMessage.value = '';
  editError.value = null;
  editing.value = true;
  await nextTick();
  orderFormRef.value?.focusFirstField();
}

async function stopEditing() {
  editing.value = false;
  editError.value = null;
  await nextTick();
  editButtonRef.value?.focus();
}

/**
 * A save refused because the order changed elsewhere reloads it (see the orderDetail store).
 * When it is now closed, or could not be loaded, its forms are gone: say why and keep focus
 * in the panel.
 *
 * @returns {Promise<boolean>} true when the order can no longer be changed here
 */
async function handleOrderChangedElsewhere() {
  const orderHidden = detail.loadError !== null;
  if (!orderHidden && !isTerminal.value) return false;
  editing.value = false;
  editError.value = null;
  // A closed order is explained here; a missing one by the panel's alert.
  if (!orderHidden) statusMessage.value = `Not saved. ${terminalNote.value}`;
  await nextTick();
  closeButtonRef.value?.focus();
  return true;
}

async function saveEdits(changes) {
  statusMessage.value = '';
  try {
    const updated = await detail.save(changes);
    if (!updated) return;
    await stopEditing();
    statusMessage.value = 'Changes saved.';
  } catch (err) {
    if (await handleOrderChangedElsewhere()) return;
    editError.value = err;
  }
}

async function recordProduction(count) {
  statusMessage.value = '';
  recordError.value = null;
  try {
    const updated = await detail.save(
      { completed_quantity: count },
      {
        describe: (saved) =>
          `Recorded ${format(saved.completed_quantity)} of ${format(saved.quantity)} units for ${saved.order_number}.`,
      },
    );
    if (updated) {
      statusMessage.value = `Recorded ${format(updated.completed_quantity)} of ${format(updated.quantity)} units.`;
    }
  } catch (err) {
    if (await handleOrderChangedElsewhere()) return;
    recordError.value = err;
  }
}

function closePanel() {
  if (detail.isOpen) detail.close();
}

// Esc fires `cancel`. While the edit form is open it closes only the form, like the form's
// Cancel button; otherwise it closes the panel through the store, so the parent removes it.
function handleCancelEvent(event) {
  event.preventDefault();
  if (editing.value) {
    stopEditing();
    return;
  }
  closePanel();
}

let returnFocusTo = null;

onMounted(() => {
  returnFocusTo = document.activeElement;
  const dialog = dialogRef.value;
  if (typeof dialog.showModal === 'function') {
    dialog.showModal();
  } else {
    dialog.setAttribute('open', '');
  }
  closeButtonRef.value?.focus();
});

onBeforeUnmount(() => {
  const dialog = dialogRef.value;
  if (dialog?.open && typeof dialog.close === 'function') {
    dialog.close();
  }
  if (returnFocusTo instanceof HTMLElement && returnFocusTo.isConnected) {
    returnFocusTo.focus();
  }
});
</script>

<template>
  <dialog
    ref="dialogRef"
    class="detail-panel"
    :aria-labelledby="headingId"
    data-testid="order-detail-panel"
    @cancel="handleCancelEvent"
    @close="closePanel"
  >
    <header class="detail-panel__header">
      <div class="detail-panel__heading">
        <h2 :id="headingId" class="section-title">{{ order ? `Order ${order.order_number}` : 'Order details' }}</h2>
        <div v-if="order" class="detail-panel__subtitle">
          <span class="detail-panel__product">{{ order.product_name }}</span>
          <StatusBadge :status="order.status" />
        </div>
      </div>
      <button
        ref="closeButtonRef"
        type="button"
        class="btn btn--secondary btn--sm"
        data-testid="close-panel"
        @click="closePanel"
      >
        Close
      </button>
    </header>

    <div class="detail-panel__body">
      <p class="detail-panel__status" role="status" data-testid="panel-status">{{ statusMessage }}</p>

      <p v-if="detail.loading && !order" class="detail-panel__message">Loading order…</p>

      <div v-else-if="detail.loadError" class="detail-panel__alert" role="alert">
        <p>{{ detail.loadError }}</p>
        <button type="button" class="btn btn--secondary btn--sm" @click="detail.reload()">Try again</button>
      </div>

      <template v-else-if="order">
        <p v-if="isTerminal" class="detail-panel__note">{{ terminalNote }}</p>

        <section class="card detail-section" :aria-labelledby="productionHeadingId">
          <h3 :id="productionHeadingId" class="detail-section__title">Production</h3>
          <ProgressBar :completed="order.completed_quantity" :planned="order.quantity" label="Units produced" />
          <p class="detail-section__summary" data-testid="production-summary">{{ productionSummary }}</p>
          <RecordProductionForm
            v-if="canRecord"
            :order="order"
            :submitting="detail.saving"
            :server-error="recordError"
            @record="recordProduction"
          />
          <p v-else-if="!isTerminal" class="detail-section__hint">Start the order to record produced units.</p>
        </section>

        <section class="card detail-section" :aria-labelledby="detailsHeadingId">
          <div class="detail-section__header">
            <h3 :id="detailsHeadingId" class="detail-section__title">Details</h3>
            <button
              v-if="!isTerminal && !editing"
              ref="editButtonRef"
              type="button"
              class="btn btn--secondary btn--sm"
              data-testid="edit-order"
              @click="startEditing"
            >
              Edit details
            </button>
          </div>
          <OrderForm
            v-if="editing"
            ref="orderFormRef"
            class="detail-section__form"
            :order="order"
            :heading-level="4"
            :submitting="detail.saving"
            :server-error="editError"
            @save="saveEdits"
            @cancel="stopEditing"
          />
          <dl v-else class="detail-list">
            <div v-for="row in detailRows" :key="row.term" class="detail-list__row">
              <dt>{{ row.term }}</dt>
              <dd :class="{ 'detail-list__value--multiline': row.multiline }">{{ row.value }}</dd>
            </div>
          </dl>
        </section>

        <section class="card detail-section" :aria-labelledby="priorityHeadingId">
          <h3 :id="priorityHeadingId" class="detail-section__title">Why this priority</h3>
          <PriorityBreakdown
            v-if="order.priority_breakdown"
            :breakdown="order.priority_breakdown"
            :score="order.priority_score"
          />
        </section>

        <section class="card detail-section" :aria-labelledby="historyHeadingId">
          <h3 :id="historyHeadingId" class="detail-section__title">History</h3>
          <ActivityTimeline :activity="detail.activity" :error="detail.activityError" />
        </section>
      </template>
    </div>
  </dialog>
</template>

<style scoped>
/* A full-height panel on the right; full width on small screens. */
.detail-panel {
  position: fixed;
  inset: 0 0 0 auto;
  width: min(40rem, 100vw);
  max-width: 100vw;
  height: 100dvh;
  max-height: 100dvh;
  margin: 0 0 0 auto;
  padding: 0;
  border: none;
  border-left: 1px solid var(--color-border);
  background-color: var(--color-bg);
  box-shadow: var(--shadow-overlay);
  color: var(--color-text);
}

.detail-panel[open] {
  display: flex;
  flex-direction: column;
}

.detail-panel::backdrop {
  background-color: rgba(15, 23, 42, 0.45);
}

.detail-panel__header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-3);
  padding: var(--space-4) var(--space-5);
  border-bottom: 1px solid var(--color-border);
  background-color: var(--color-surface);
}

.detail-panel__heading {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  min-width: 0;
}

.detail-panel__subtitle {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
}

.detail-panel__product {
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
  overflow-wrap: anywhere;
}

.detail-panel__body {
  flex: 1;
  overflow-y: auto;
  overscroll-behavior: contain;
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  padding: var(--space-4) var(--space-5) var(--space-8);
}

.detail-panel__status {
  margin: 0;
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--color-success-border);
  border-radius: var(--radius-sm);
  background-color: var(--color-success-soft);
  color: var(--color-success);
  font-size: var(--text-sm);
  font-weight: 600;
}

/* Kept in the page while empty so screen readers already know the live region. */
.detail-panel__status:empty {
  padding: 0;
  border: none;
}

.detail-panel__message {
  margin: 0;
  color: var(--color-text-secondary);
}

.detail-panel__alert {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  padding: var(--space-3);
  border: 1px solid var(--color-danger-border);
  border-radius: var(--radius-sm);
  background-color: var(--color-danger-soft);
  color: var(--color-danger);
  font-weight: 600;
}

.detail-panel__alert p {
  margin: 0;
}

.detail-panel__note {
  margin: 0;
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-sm);
  background-color: var(--color-surface-muted);
  color: var(--color-text-secondary);
  font-size: var(--text-sm);
}

.detail-section {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding: var(--space-4);
}

.detail-section__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}

.detail-section__title {
  margin: 0;
  font-size: var(--text-md);
  font-weight: 700;
}

.detail-section__summary,
.detail-section__hint {
  margin: 0;
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
}

/* The order form is already a card; inside this one it drops its own frame. */
.detail-section__form {
  border: none;
  box-shadow: none;
  padding: 0;
}

.detail-list {
  margin: 0;
  display: grid;
  grid-template-columns: 1fr;
}

.detail-list__row {
  display: grid;
  grid-template-columns: minmax(7rem, 35%) minmax(0, 1fr);
  gap: var(--space-3);
  padding: var(--space-2) 0;
  border-bottom: 1px solid var(--color-border);
}

.detail-list__row:last-child {
  border-bottom: none;
}

.detail-list dt {
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-text-secondary);
}

.detail-list dd {
  margin: 0;
  font-size: var(--text-sm);
  overflow-wrap: anywhere;
}

.detail-list__value--multiline {
  white-space: pre-line;
}
</style>
