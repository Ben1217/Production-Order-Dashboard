<script setup>
import { computed } from 'vue';
import { describeActivity, formatActivityTime } from '../utils/activity.js';

/** An order's history, newest first, as the API returns it. */
const props = defineProps({
  activity: {
    type: Array,
    required: true,
  },
  /** Why the history could not be refreshed; the entries already loaded stay shown. */
  error: {
    type: String,
    default: null,
  },
});

const entries = computed(() =>
  props.activity.map((entry) => ({
    ...describeActivity(entry),
    id: entry.id,
    createdAt: entry.created_at,
    time: formatActivityTime(entry.created_at),
  })),
);
</script>

<template>
  <div class="activity">
    <p v-if="error" class="activity__error" role="status" data-testid="activity-error">{{ error }}</p>
    <p v-if="entries.length === 0" class="activity__empty">No history recorded yet.</p>
    <ol v-else class="activity__list">
      <li v-for="entry in entries" :key="entry.id" class="activity__item" data-testid="activity-item">
        <span class="activity__marker" aria-hidden="true"></span>
        <div class="activity__body">
          <p class="activity__title">{{ entry.title }}</p>
          <ul v-if="entry.lines.length > 0" class="activity__lines" role="list">
            <li v-for="line in entry.lines" :key="line">{{ line }}</li>
          </ul>
          <p class="activity__meta">
            {{ entry.actor }} · <time :datetime="entry.createdAt">{{ entry.time }}</time>
          </p>
        </div>
      </li>
    </ol>
  </div>
</template>

<style scoped>
.activity__error {
  margin: 0 0 var(--space-3);
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-sm);
  background-color: var(--color-warning-soft);
  border: 1px solid var(--color-warning-border);
  color: var(--color-warning);
  font-size: var(--text-sm);
  font-weight: 600;
}

.activity__empty {
  margin: 0;
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
}

.activity__list {
  margin: 0;
  padding: 0;
  list-style: none;
}

/* A thin rail joins the markers, newest at the top. */
.activity__item {
  position: relative;
  display: grid;
  grid-template-columns: 0.75rem minmax(0, 1fr);
  gap: var(--space-3);
  padding-bottom: var(--space-4);
}

.activity__item:not(:last-child)::before {
  content: '';
  position: absolute;
  left: calc(0.375rem - 1px);
  top: 1rem;
  bottom: 0;
  width: 2px;
  background-color: var(--color-border);
}

.activity__marker {
  width: 0.75rem;
  height: 0.75rem;
  margin-top: 0.3rem;
  border-radius: 50%;
  border: 2px solid var(--color-border-input);
  background-color: var(--color-surface);
}

.activity__title {
  margin: 0;
  font-size: var(--text-sm);
  font-weight: 700;
}

.activity__lines {
  margin: var(--space-1) 0 0;
  padding: 0;
  list-style: none;
  font-size: var(--text-sm);
  color: var(--color-text);
  overflow-wrap: anywhere;
}

.activity__meta {
  margin: var(--space-1) 0 0;
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
}
</style>
