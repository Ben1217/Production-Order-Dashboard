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
      <span class="status-filter__label">{{ triggerLabel }}</span>
      <svg class="status-filter__caret" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
        <path
          fill-rule="evenodd"
          d="M5.23 7.21a.75.75 0 0 1 1.06.02L10 11.17l3.71-3.94a.75.75 0 1 1 1.08 1.04l-4.25 4.5a.75.75 0 0 1-1.08 0l-4.25-4.5a.75.75 0 0 1 .02-1.06z"
          clip-rule="evenodd"
        />
      </svg>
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

/* Looks like the other filter fields (see .input in base.css). */
.status-filter__trigger {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  width: 100%;
  min-height: var(--control-height);
  padding: var(--space-2) 0.6rem var(--space-2) var(--space-3);
  border: 1px solid var(--color-border-input);
  border-radius: var(--radius-sm);
  background-color: var(--color-surface);
  font-size: var(--text-md);
  line-height: var(--leading-tight);
  color: var(--color-text);
  text-align: left;
  cursor: pointer;
}

/* A long selection is cut short on screen; the button's full name is still read out. */
.status-filter__label {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.status-filter__trigger[aria-expanded='true'] {
  border-color: var(--color-focus);
}

.status-filter__caret {
  width: 1.1rem;
  height: 1.1rem;
  flex-shrink: 0;
  color: var(--color-text-secondary);
}

.status-filter__panel {
  position: absolute;
  top: calc(100% + var(--space-1));
  left: 0;
  z-index: 20;
  min-width: 15rem;
  padding: var(--space-2);
  background-color: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-overlay);
}

.status-filter__panel:focus {
  outline: none;
}

.status-filter__fieldset {
  display: flex;
  flex-direction: column;
  gap: 0.125rem;
  margin: 0;
  padding: 0;
  border: 0;
}

.status-filter__presets {
  display: flex;
  gap: var(--space-2);
  padding: 0 0 var(--space-2);
  margin-bottom: var(--space-1);
  border-bottom: 1px solid var(--color-border);
}

.status-filter__preset {
  min-height: var(--control-height-sm);
  padding: 0 var(--space-2);
  background: none;
  border: none;
  border-radius: var(--radius-sm);
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-action);
  cursor: pointer;
}

.status-filter__preset:hover {
  color: var(--color-action-hover);
  text-decoration: underline;
}

.status-filter__option {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  min-height: 2.25rem;
  padding: var(--space-1) var(--space-2);
  border-radius: var(--radius-sm);
  cursor: pointer;
}

.status-filter__option:hover {
  background-color: var(--color-bg);
}

.status-filter__option input {
  width: 1rem;
  height: 1rem;
  margin: 0;
  accent-color: var(--color-action);
}

.status-filter__count {
  margin-left: auto;
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
  font-variant-numeric: tabular-nums;
}
</style>
