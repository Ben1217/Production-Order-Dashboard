<script setup>
import { computed, onBeforeUnmount, onMounted, ref, useId } from 'vue';
import StatusBadge from './StatusBadge.vue';
import { ACTIVE_STATUSES, ORDER_STATUS_OPTIONS } from '../constants/orderStatuses.js';

const props = defineProps({
  selected: {
    type: Array,
    default: () => [],
  },
  counts: {
    type: Object,
    default: () => ({}),
  },
});

const emit = defineEmits(['change']);

const MAX_LISTED_LABELS = 2;

const panelId = useId();
const isOpen = ref(false);
const rootRef = ref(null);
const triggerRef = ref(null);

const selectedLabels = computed(() =>
  ORDER_STATUS_OPTIONS.filter((option) => props.selected.includes(option.value)).map(
    (option) => option.label,
  ),
);

const isActivePreset = computed(
  () =>
    props.selected.length === ACTIVE_STATUSES.length &&
    ACTIVE_STATUSES.every((status) => props.selected.includes(status)),
);

const triggerLabel = computed(() => {
  const labels = selectedLabels.value;
  if (labels.length === 0) return 'All Statuses';
  if (isActivePreset.value) return 'Active Statuses';
  if (labels.length <= MAX_LISTED_LABELS) return labels.join(', ');
  return `${labels.length} Statuses`;
});

function isSelected(status) {
  return props.selected.includes(status);
}

function countFor(status) {
  return props.counts?.[status] ?? 0;
}

function togglePanel() {
  isOpen.value = !isOpen.value;
}

function closePanel({ restoreFocus = false } = {}) {
  if (!isOpen.value) return;
  isOpen.value = false;
  if (restoreFocus) {
    triggerRef.value?.focus();
  }
}

function toggleStatus(event, status) {
  const nextSelection = isSelected(status)
    ? props.selected.filter((item) => item !== status)
    : [...props.selected, status];
  emit('change', nextSelection);
  // Controlled checkbox: undo the browser's own toggle so the box keeps showing
  // the `selected` prop until the parent passes the new selection back down.
  event.target.checked = isSelected(status);
}

function selectAll() {
  emit('change', []);
}

function selectActive() {
  emit('change', [...ACTIVE_STATUSES]);
}

// Close when keyboard focus moves to an element outside the dropdown (e.g. Tab).
// A null relatedTarget (window blur, click on empty page) is left to the pointer handler.
function handleFocusOut(event) {
  const nextFocus = event.relatedTarget;
  if (nextFocus instanceof Node && !rootRef.value?.contains(nextFocus)) {
    closePanel();
  }
}

function handleDocumentPointerDown(event) {
  if (isOpen.value && !rootRef.value?.contains(event.target)) {
    closePanel();
  }
}

onMounted(() => {
  document.addEventListener('pointerdown', handleDocumentPointerDown);
});

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', handleDocumentPointerDown);
});
</script>

<template>
  <div
    ref="rootRef"
    class="status-filter"
    @keydown.esc="closePanel({ restoreFocus: true })"
    @focusout="handleFocusOut"
  >
    <button
      ref="triggerRef"
      type="button"
      class="status-filter__trigger"
      data-testid="status-filter-trigger"
      :aria-expanded="isOpen ? 'true' : 'false'"
      :aria-controls="isOpen ? panelId : undefined"
      @click="togglePanel"
    >
      <span class="sr-only">Status filter: </span>
      <span>{{ triggerLabel }}</span>
      <span class="status-filter__caret" aria-hidden="true">▾</span>
    </button>

    <!-- tabindex="-1" lets a click on empty panel space keep focus inside the dropdown,
         so handleFocusOut does not treat it as leaving. -->
    <div
      v-if="isOpen"
      :id="panelId"
      class="status-filter__panel"
      tabindex="-1"
      data-testid="status-filter-panel"
    >
      <fieldset class="status-filter__fieldset">
        <legend class="sr-only">Show orders with status</legend>

        <div class="status-filter__presets">
          <button
            type="button"
            class="status-filter__preset"
            data-testid="status-filter-all"
            @click="selectAll"
          >
            All
          </button>
          <button
            type="button"
            class="status-filter__preset"
            data-testid="status-filter-active"
            @click="selectActive"
          >
            Active only
          </button>
        </div>

        <label
          v-for="option in ORDER_STATUS_OPTIONS"
          :key="option.value"
          class="status-filter__option"
          :data-testid="`status-option-${option.value}`"
        >
          <input
            type="checkbox"
            :value="option.value"
            :checked="isSelected(option.value)"
            @change="toggleStatus($event, option.value)"
          />
          <StatusBadge :status="option.value" />
          <span class="status-filter__count">
            {{ countFor(option.value).toLocaleString('en-US') }}<span class="sr-only">{{
              countFor(option.value) === 1 ? ' order' : ' orders'
            }}</span>
          </span>
        </label>
      </fieldset>
    </div>
  </div>
</template>

<style scoped>
.status-filter {
  position: relative;
}

.status-filter__trigger {
  display: inline-flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  min-width: 150px;
  padding: 0.48rem 0.7rem;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  background: #ffffff;
  font-family: inherit;
  font-size: 0.86rem;
  color: #0f172a;
  cursor: pointer;
}

.status-filter__trigger:focus-visible {
  outline: 2px solid #0284c7;
  outline-offset: 1px;
}

.status-filter__caret {
  font-size: 0.75rem;
  color: #64748b;
}

.status-filter__panel {
  position: absolute;
  top: calc(100% + 4px);
  left: 0;
  z-index: 20;
  min-width: 230px;
  padding: 0.5rem;
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  box-shadow: 0 8px 24px rgba(15, 23, 42, 0.12);
}

.status-filter__panel:focus {
  outline: none;
}

.status-filter__fieldset {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  margin: 0;
  padding: 0;
  border: 0;
}

.status-filter__presets {
  display: flex;
  gap: 0.4rem;
  padding: 0.15rem 0.25rem 0.45rem;
  margin-bottom: 0.25rem;
  border-bottom: 1px solid #f1f5f9;
}

.status-filter__preset {
  background: none;
  border: none;
  padding: 0.15rem 0.25rem;
  font-family: inherit;
  font-size: 0.8rem;
  font-weight: 600;
  color: #0369a1;
  cursor: pointer;
}

.status-filter__preset:hover {
  text-decoration: underline;
}

.status-filter__option {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  padding: 0.35rem 0.4rem;
  border-radius: 6px;
  cursor: pointer;
}

.status-filter__option:hover {
  background: #f8fafc;
}

.status-filter__count {
  margin-left: auto;
  font-size: 0.8rem;
  color: #64748b;
  font-variant-numeric: tabular-nums;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}
</style>
