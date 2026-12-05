<script setup>
/**
 * Why an order has its priority score: each factor of the scoring formula with the points
 * it adds or subtracts, from `priority_breakdown` (computed by the API with the same code
 * that computes the score).
 */
defineProps({
  /** `priority_breakdown` from the API: `{ raw_score, factors, note }`. */
  breakdown: {
    type: Object,
    required: true,
  },
  score: {
    type: Number,
    required: true,
  },
});

/** "+45", "−10" (a true minus sign) or "0". */
function signedPoints(points) {
  if (points > 0) return `+${points}`;
  if (points < 0) return `−${Math.abs(points)}`;
  return '0';
}
</script>

<template>
  <div class="breakdown">
    <ul v-if="breakdown.factors.length > 0" class="breakdown__factors" role="list">
      <li v-for="item in breakdown.factors" :key="item.factor" class="factor" data-testid="priority-factor">
        <span class="factor__label">{{ item.label }}</span>
        <span
          class="factor__points"
          :class="{ 'factor__points--negative': item.points < 0 }"
        >{{ signedPoints(item.points) }}</span>
        <span class="factor__explanation">{{ item.explanation }}</span>
      </li>
    </ul>
    <p v-if="breakdown.factors.length > 0" class="breakdown__total" data-testid="priority-total">
      Score <strong>{{ score }}</strong> out of 100
    </p>
    <p v-if="breakdown.note" class="breakdown__note" data-testid="priority-note">{{ breakdown.note }}</p>
  </div>
</template>

<style scoped>
.breakdown {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.breakdown__factors {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
}

.factor {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 0 var(--space-3);
  padding: var(--space-2) 0;
  border-bottom: 1px solid var(--color-border);
}

.factor__label {
  font-size: var(--text-sm);
  font-weight: 600;
}

.factor__points {
  font-size: var(--text-sm);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  text-align: right;
}

.factor__points--negative {
  color: var(--color-text-secondary);
}

.factor__explanation {
  grid-column: 1 / -1;
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
}

.breakdown__total {
  margin: 0;
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
  text-align: right;
}

.breakdown__total strong {
  color: var(--color-text);
  font-size: var(--text-md);
}

.breakdown__note {
  margin: 0;
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-sm);
  background-color: var(--color-surface-muted);
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
}
</style>
