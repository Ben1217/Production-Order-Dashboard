<script setup>
import { ref } from 'vue';

/**
 * A labelled list of horizontal bars, one hue (the data blue): the name, the bar and one
 * printed figure per row. Hover or keyboard focus shows the full detail in a tooltip, and
 * the same numbers are available as a table, so nothing depends on seeing the bars.
 *
 * `bar` sizes each bar against `max` on a bare baseline (a count chart); `meter` draws a
 * light track of the same hue behind the fill (a share of a whole).
 */
defineProps({
  /**
   * One per bar: `{ key, label, value, max, valueLabel, detail, cells }`. `detail` is the
   * full reading ("30 of 120 units produced"); `cells` is the row in the table view.
   */
  rows: {
    type: Array,
    required: true,
  },
  /** Names the list for assistive technology. */
  label: {
    type: String,
    required: true,
  },
  variant: {
    type: String,
    default: 'bar',
    validator: (value) => ['bar', 'meter'].includes(value),
  },
  /** Column headings of the table view; the first column holds each row's name. */
  tableHeaders: {
    type: Array,
    required: true,
  },
});

const activeKey = ref(null);

function fillWidth(row) {
  if (!(row.max > 0)) return '0%';
  return `${Math.min(100, Math.max(0, (row.value * 100) / row.max))}%`;
}

function show(row) {
  activeKey.value = row.key;
}

function hide(row) {
  if (activeKey.value === row.key) activeKey.value = null;
}
</script>

<template>
  <div class="bar-list">
    <ul class="bar-list__rows" role="list" :aria-label="label">
      <li
        v-for="row in rows"
        :key="row.key"
        class="bar-row"
        tabindex="0"
        :aria-label="`${row.label}: ${row.detail}`"
        data-testid="bar-row"
        @focus="show(row)"
        @blur="hide(row)"
        @pointerenter="show(row)"
        @pointerleave="hide(row)"
        @keydown.esc="hide(row)"
      >
        <span class="bar-row__label">{{ row.label }}</span>
        <span class="bar-row__track" :class="{ 'bar-row__track--meter': variant === 'meter' }" aria-hidden="true">
          <span class="bar-row__fill" :style="{ width: fillWidth(row) }"></span>
        </span>
        <span class="bar-row__value">{{ row.valueLabel }}</span>
        <span v-if="activeKey === row.key" class="bar-row__tooltip" aria-hidden="true" data-testid="bar-tooltip">
          {{ row.detail }}
        </span>
      </li>
    </ul>

    <details class="bar-list__table">
      <summary>Show as table</summary>
      <div class="table-scroll">
        <table>
          <thead>
            <tr>
              <th v-for="header in tableHeaders" :key="header" scope="col">{{ header }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in rows" :key="row.key">
              <th scope="row">{{ row.cells[0] }}</th>
              <td v-for="(cell, index) in row.cells.slice(1)" :key="`${row.key}-${index}`">{{ cell }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </details>
  </div>
</template>

<style scoped>
.bar-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.bar-list__rows {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
}

/* The whole row is the hover and focus target, so it is far larger than the bar. */
.bar-row {
  position: relative;
  display: grid;
  grid-template-columns: minmax(4.5rem, 38%) minmax(0, 1fr) 3rem;
  align-items: center;
  gap: var(--space-3);
  min-height: 2rem;
  padding: var(--space-1) var(--space-2);
  border-radius: var(--radius-sm);
  cursor: default;
}

.bar-row:hover,
.bar-row:focus-visible {
  background-color: var(--color-surface-muted);
}

.bar-row:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}

.bar-row__label {
  overflow: hidden;
  font-size: var(--text-sm);
  color: var(--color-text);
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* Count bars: no track, a square baseline at the left and a 4px rounded data end. */
.bar-row__track {
  display: block;
  height: 1rem;
}

.bar-row__fill {
  display: block;
  height: 100%;
  border-radius: 0 4px 4px 0;
  background-color: var(--color-data);
}

/* Meters: a thin track of the same hue shows the whole the fill is part of. */
.bar-row__track--meter {
  height: 8px;
  overflow: hidden;
  border-radius: 4px;
  background-color: var(--color-data-track);
}

.bar-row__track--meter .bar-row__fill {
  border-radius: 4px;
}

.bar-row__value {
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-text);
  font-variant-numeric: tabular-nums;
  text-align: right;
}

.bar-row__tooltip {
  position: absolute;
  z-index: 2;
  right: var(--space-2);
  bottom: calc(100% - var(--space-1));
  max-width: min(18rem, 90%);
  padding: var(--space-1) var(--space-2);
  border-radius: var(--radius-sm);
  background-color: var(--color-text);
  color: var(--color-surface);
  font-size: var(--text-xs);
  font-weight: 600;
  line-height: var(--leading-tight);
  box-shadow: var(--shadow-overlay);
  pointer-events: none;
}

.bar-list__table summary {
  width: fit-content;
  min-height: 2rem;
  display: flex;
  align-items: center;
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-action);
  cursor: pointer;
}

.bar-list__table summary:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 2px;
  border-radius: var(--radius-sm);
}

.table-scroll {
  overflow-x: auto;
  margin-top: var(--space-2);
}

.bar-list__table table {
  width: 100%;
  border-collapse: collapse;
  font-size: var(--text-sm);
}

.bar-list__table th,
.bar-list__table td {
  padding: var(--space-1) var(--space-2);
  border-bottom: 1px solid var(--color-border);
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.bar-list__table th:first-child {
  text-align: left;
}

.bar-list__table thead th {
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.bar-list__table tbody th {
  font-weight: 600;
}

@media (forced-colors: active) {
  .bar-row__fill {
    background-color: Highlight;
  }

  .bar-row__track--meter {
    border: 1px solid CanvasText;
  }
}
</style>
