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

/** The points each factor contributes for an order that is still active. */
function scoreFactors(order, daysUntilDue) {
  return {
    tier: TIER_WEIGHTS[order.priority_tier] ?? TIER_WEIGHTS.normal,
    due_date: getDueDateUrgencyBonus(daysUntilDue),
    quantity: getQuantityFactor(order.quantity),
    status: getStatusModifier(order.status),
  };
}

function sumFactors(points) {
  return points.tier + points.due_date + points.quantity + points.status;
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

  const rawScore = sumFactors(scoreFactors(order, daysUntilDue));
  const priorityScore = Math.max(1, Math.min(100, Math.round(rawScore)));

  return {
    priority_score: priorityScore,
    priority_band: getPriorityBand(priorityScore, order.status),
    days_until_due: daysUntilDue,
    is_overdue: isOverdue,
  };
}

// ---------------------------------------------------------------------------
// Explanation: the same factors as calculatePriorityDetails, in words.
// ---------------------------------------------------------------------------

const STATUS_WORDS = Object.freeze({
  pending: 'Pending',
  in_progress: 'In progress',
  on_hold: 'On hold',
  completed: 'Completed',
  cancelled: 'Cancelled',
});

const numberFormat = new Intl.NumberFormat('en-US');

function pluralDays(days) {
  return `${days} ${days === 1 ? 'day' : 'days'}`;
}

function describeTier(tier, points) {
  const name = tier ? tier[0].toUpperCase() + tier.slice(1) : 'Normal';
  return `${name} tier adds ${points} points.`;
}

function describeDueDate(daysUntilDue, points) {
  if (daysUntilDue < 0) {
    const { basePoints, pointsPerDayLate, maxPoints } = OVERDUE_URGENCY;
    return `Overdue by ${pluralDays(-daysUntilDue)}: ${basePoints} + ${pointsPerDayLate} per day late = ${points} points (at most ${maxPoints}).`;
  }
  if (daysUntilDue === 0) return `Due today adds ${points} points.`;
  if (daysUntilDue === 1) return `Due tomorrow adds ${points} points.`;

  const step = DUE_SOON_URGENCY_STEPS.find(({ withinDays }) => daysUntilDue <= withinDays);
  if (!step) {
    const lastWindow = DUE_SOON_URGENCY_STEPS.at(-1).withinDays;
    return `Due in ${pluralDays(daysUntilDue)}: more than ${lastWindow} days away, so it adds no points.`;
  }
  return `Due in ${pluralDays(daysUntilDue)} (within ${pluralDays(step.withinDays)}) adds ${points} points.`;
}

function describeQuantity(quantity, points) {
  const { maxPoints, scaleMaxQuantity } = QUANTITY_FACTOR;
  const units = Number(quantity) === 1 ? '1 unit adds' : `${numberFormat.format(quantity)} units add`;
  return `${units} ${points} points (log scale: 1 unit adds 0, ${numberFormat.format(scaleMaxQuantity)} units add ${maxPoints}).`;
}

function describeStatus(status, points) {
  const name = STATUS_WORDS[status] ?? status;
  if (points > 0) return `${name} adds ${points} points.`;
  if (points < 0) return `${name} subtracts ${-points} points.`;
  return `${name} adds no points.`;
}

/**
 * Why an order has its priority score: the result of calculatePriorityDetails plus each
 * factor's points and a sentence explaining them. `raw_score` is the sum of the factors;
 * `note` explains when the score differs from it (kept within 1-100, or a finished order).
 *
 * @returns {ReturnType<typeof calculatePriorityDetails> & {
 *   raw_score: number,
 *   factors: { factor: 'tier' | 'due_date' | 'quantity' | 'status', label: string, points: number, explanation: string }[],
 *   note: string | null,
 * }}
 */
export function explainPriorityScore(order, referenceDate = new Date()) {
  const details = calculatePriorityDetails(order, referenceDate);

  if (isTerminalStatus(order.status)) {
    const name = STATUS_WORDS[order.status] ?? order.status;
    return {
      ...details,
      raw_score: 0,
      factors: [],
      note: `${name} orders are finished, so they are not scheduled and score 0.`,
    };
  }

  const points = scoreFactors(order, details.days_until_due);
  const rawScore = sumFactors(points);
  return {
    ...details,
    raw_score: rawScore,
    factors: [
      { factor: 'tier', label: 'Priority tier', points: points.tier, explanation: describeTier(order.priority_tier, points.tier) },
      {
        factor: 'due_date',
        label: 'Due date',
        points: points.due_date,
        explanation: describeDueDate(details.days_until_due, points.due_date),
      },
      {
        factor: 'quantity',
        label: 'Quantity',
        points: points.quantity,
        explanation: describeQuantity(order.quantity, points.quantity),
      },
      { factor: 'status', label: 'Status', points: points.status, explanation: describeStatus(order.status, points.status) },
    ],
    note:
      rawScore === details.priority_score
        ? null
        : `The factors add up to ${rawScore}; scores are kept between 1 and 100, so it counts as ${details.priority_score}.`,
  };
}
