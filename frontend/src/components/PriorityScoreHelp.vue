<script setup>
import { PRIORITY_BANDS } from '../constants/priorityBands.js';

const MAX_SCORE = 100;

// Each level runs from its own minimum up to just below the next level's minimum.
const bandRanges = PRIORITY_BANDS.map((band, index) => ({
  ...band,
  maxScore: index === 0 ? MAX_SCORE : PRIORITY_BANDS[index - 1].minScore - 1,
}));
</script>

<template>
  <!--
    The point values below describe the rules in backend/src/domain/priorityScore.js.
    Update both together.
  -->
  <details class="score-help" data-testid="priority-help">
    <summary class="score-help__summary">
      <svg class="score-help__icon" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
        <path
          fill-rule="evenodd"
          d="M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0zM8.94 6.94a1.5 1.5 0 0 1 2.56 1.06c0 .44-.2.7-.64 1.06l-.2.16C10.06 9.7 9.25 10.3 9.25 11.5a.75.75 0 0 0 1.5 0c0-.44.2-.7.64-1.06l.2-.16c.6-.48 1.41-1.08 1.41-2.28a3 3 0 0 0-5.12-2.12.75.75 0 1 0 1.06 1.06zM10 15a1 1 0 1 0 0-2 1 1 0 0 0 0 2z"
          clip-rule="evenodd"
        />
      </svg>
      What does priority mean?
    </summary>
    <div class="score-help__body">
      <p class="score-help__intro">
        Each open order gets a priority score from 1 to 100. The higher the score, the sooner it
        should be worked on. The score combines the planner's priority, how close the due date is,
        the quantity, and the status. Completed and cancelled orders are not ranked.
      </p>

      <p class="score-help__heading">Levels</p>
      <ul class="score-help__levels">
        <li v-for="band in bandRanges" :key="band.value" data-testid="priority-band-range">
          {{ band.label }}: {{ band.minScore }}–{{ band.maxScore }}
        </li>
      </ul>

      <p class="score-help__heading">How the score is worked out</p>
      <p>
        Scores are worked out again each time the list loads, so an order moves up as its due date
        gets closer, and straight away when its quantity, due date, planner priority, or status
        changes.
      </p>
      <p class="score-help__formula">Score = planner priority + due date + quantity + status</p>
      <ul>
        <li><strong>Planner priority</strong>: Low 10, Normal 25, High 45, Urgent 65.</li>
        <li>
          <strong>Due date</strong>: overdue 35, plus 2 for each day late, up to 45. Due today 30,
          tomorrow 24, within 3 days 16, within a week 8, within 2 weeks 4, within 30 days 2.
        </li>
        <li>
          <strong>Quantity</strong>: up to 15, rising with each tenfold increase (10 units 3,
          1,000 units 8, 1,000,000 units 15).
        </li>
        <li><strong>Status</strong>: In progress +5 (keep it moving), On hold −10.</li>
      </ul>
      <p class="score-help__note">
        This is a transparent, rule-based score, not a trained machine-learning model. It suggests
        an order of work; planners still decide.
      </p>
    </div>
  </details>
</template>

<style scoped>
.score-help {
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
}

.score-help__summary {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  min-height: var(--control-height-sm);
  padding: 0 var(--space-1);
  border-radius: var(--radius-sm);
  font-weight: 600;
  color: var(--color-action);
  cursor: pointer;
  list-style: none;
}

.score-help__summary::-webkit-details-marker {
  display: none;
}

.score-help__summary:hover {
  color: var(--color-action-hover);
  text-decoration: underline;
}

.score-help__icon {
  width: 1.125rem;
  height: 1.125rem;
  flex-shrink: 0;
}

.score-help__body {
  margin-top: var(--space-2);
  padding: var(--space-4);
  background-color: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-card);
}

.score-help__body p,
.score-help__body ul {
  margin: 0 0 var(--space-3);
}

.score-help__body ul {
  padding-left: var(--space-5);
}

.score-help__intro {
  font-size: var(--text-md);
  color: var(--color-text);
}

.score-help__body .score-help__heading {
  margin-bottom: var(--space-1);
  font-weight: 700;
  color: var(--color-text);
}

.score-help__levels {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1) var(--space-6);
}

.score-help__formula {
  font-weight: 700;
  color: var(--color-text);
}

.score-help__body .score-help__note {
  margin-bottom: 0;
  font-style: italic;
}
</style>
