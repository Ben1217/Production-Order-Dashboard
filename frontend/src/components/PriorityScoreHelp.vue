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
    <summary>How is the priority score calculated?</summary>
    <div class="score-help__body">
      <p>
        Every open order gets a score from 1 to 100. Scores are worked out again each time the list
        loads, so an order moves up as its due date gets closer, and straight away when its
        quantity, due date, tier, or status changes. Completed and cancelled orders are not ranked.
      </p>
      <p class="score-help__formula">Score = tier + due date + quantity + status</p>
      <ul>
        <li><strong>Tier</strong> (chosen by the planner): Low 10, Normal 25, High 45, Urgent 65.</li>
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
      <p class="score-help__levels-title">Levels</p>
      <ul class="score-help__levels">
        <li v-for="band in bandRanges" :key="band.value" data-testid="priority-band-range">
          {{ band.label }}: {{ band.minScore }}–{{ band.maxScore }}
        </li>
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
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  font-size: 0.85rem;
  color: #334155;
}

.score-help summary {
  cursor: pointer;
  padding: 0.6rem 0.9rem;
  font-weight: 600;
  color: #0369a1;
}

.score-help summary:focus-visible {
  outline: 2px solid #0369a1;
  outline-offset: -2px;
  border-radius: 10px;
}

.score-help__body {
  padding: 0 0.9rem 0.8rem;
}

.score-help__body p,
.score-help__body ul {
  margin: 0 0 0.55rem;
}

.score-help__body ul {
  padding-left: 1.2rem;
}

.score-help__formula {
  font-weight: 700;
  color: #0f172a;
}

.score-help__levels-title {
  font-weight: 700;
  margin-bottom: 0.25rem;
}

.score-help__levels {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem 1.5rem;
}

.score-help__note {
  color: #475569;
  font-style: italic;
  margin-bottom: 0;
}
</style>
