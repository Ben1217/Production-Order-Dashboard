import { isTerminalStatus } from './statusTransitions.js';

export const PRIORITY_TIERS = Object.freeze(['low', 'normal', 'high', 'urgent']);

export const TIER_WEIGHTS = Object.freeze({
  low: 10,
  normal: 25,
  high: 45,
  urgent: 65,
});

const MS_PER_DAY = 86_400_000;

/**
 * Parses a YYYY-MM-DD calendar date string into UTC midnight milliseconds.
 */
export function parseIsoDateToUtcMs(dateStr) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr ?? '').trim());
  if (!match) {
    throw new Error(`Invalid ISO date format "${dateStr}". Expected YYYY-MM-DD.`);
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utcMs = Date.UTC(year, month - 1, day);
  const check = new Date(utcMs);

  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    throw new Error(`Invalid calendar date "${dateStr}".`);
  }

  return utcMs;
}

/**
 * Calculates whole calendar days from referenceDate (UTC day) until dueDate.
 * Negative values indicate overdue orders.
 */
export function calculateDaysUntilDue(dueDateStr, referenceDate = new Date()) {
  const dueUtcMs = parseIsoDateToUtcMs(dueDateStr);
  const refUtcMs = Date.UTC(
    referenceDate.getUTCFullYear(),
    referenceDate.getUTCMonth(),
    referenceDate.getUTCDate(),
  );
  return Math.round((dueUtcMs - refUtcMs) / MS_PER_DAY);
}

// ---------------------------------------------------------------------------
// Scoring rules. Each factor is a small table or constant so it can be tuned
// (or a factor added) without touching calculatePriorityDetails.
// ---------------------------------------------------------------------------

/** Overdue orders: 35 points, plus 2 per day late, up to 45. */
export const OVERDUE_URGENCY = Object.freeze({ basePoints: 35, pointsPerDayLate: 2, maxPoints: 45 });

/** Orders not yet due: the first step whose window contains the due date applies. */
export const DUE_SOON_URGENCY_STEPS = Object.freeze([
  Object.freeze({ withinDays: 0, points: 30 }),
  Object.freeze({ withinDays: 1, points: 24 }),
  Object.freeze({ withinDays: 3, points: 16 }),
  Object.freeze({ withinDays: 7, points: 8 }),
  Object.freeze({ withinDays: 14, points: 4 }),
  Object.freeze({ withinDays: 30, points: 2 }),
]);

/**
 * Batch size counts on a log scale: each 10x more units adds the same number of points, so
 * 1 unit adds 0 and the largest quantity an order may have (scaleMaxQuantity) adds maxPoints.
 */
export const QUANTITY_FACTOR = Object.freeze({ maxPoints: 15, scaleMaxQuantity: 1_000_000 });

export const STATUS_MODIFIERS = Object.freeze({ in_progress: 5, on_hold: -10 });

/** Highest band first; a score belongs to the first band whose minimum it reaches. */
export const PRIORITY_BANDS = Object.freeze([
  Object.freeze({ band: 'critical', minScore: 80 }),
  Object.freeze({ band: 'high', minScore: 60 }),
  Object.freeze({ band: 'medium', minScore: 35 }),
  Object.freeze({ band: 'low', minScore: 1 }),
]);

function getDueDateUrgencyBonus(daysUntilDue) {
  if (daysUntilDue < 0) {
    const { basePoints, pointsPerDayLate, maxPoints } = OVERDUE_URGENCY;
    return Math.min(maxPoints, basePoints + Math.abs(daysUntilDue) * pointsPerDayLate);
  }
  const step = DUE_SOON_URGENCY_STEPS.find(({ withinDays }) => daysUntilDue <= withinDays);
  return step ? step.points : 0;
}

function getQuantityFactor(quantity) {
  const { maxPoints, scaleMaxQuantity } = QUANTITY_FACTOR;
  const safeQty = Math.min(scaleMaxQuantity, Math.max(1, Number(quantity) || 1));
  return Math.round((Math.log10(safeQty) / Math.log10(scaleMaxQuantity)) * maxPoints);
}

function getStatusModifier(status) {
  return STATUS_MODIFIERS[status] ?? 0;
}

export function getPriorityBand(score, status) {
  if (isTerminalStatus(status) || score <= 0) return 'none';
  return PRIORITY_BANDS.find(({ minScore }) => score >= minScore)?.band ?? 'low';
}

/**
 * Computes deterministic scheduling priority score (0..100) and urgency flags.
 */
export function calculatePriorityDetails(order, referenceDate = new Date()) {
  const daysUntilDue = calculateDaysUntilDue(order.due_date, referenceDate);
  const terminal = isTerminalStatus(order.status);
  const isOverdue = !terminal && daysUntilDue < 0;

  if (terminal) {
    return {
      priority_score: 0,
      priority_band: 'none',
      days_until_due: daysUntilDue,
      is_overdue: false,
    };
  }

  const tierWeight = TIER_WEIGHTS[order.priority_tier] ?? TIER_WEIGHTS.normal;
  const urgencyBonus = getDueDateUrgencyBonus(daysUntilDue);
  const quantityFactor = getQuantityFactor(order.quantity);
  const statusModifier = getStatusModifier(order.status);

  const rawScore = tierWeight + urgencyBonus + quantityFactor + statusModifier;
  const priorityScore = Math.max(1, Math.min(100, Math.round(rawScore)));

  return {
    priority_score: priorityScore,
    priority_band: getPriorityBand(priorityScore, order.status),
    days_until_due: daysUntilDue,
    is_overdue: isOverdue,
  };
}
