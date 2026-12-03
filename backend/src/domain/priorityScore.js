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

function getDueDateUrgencyBonus(daysUntilDue) {
  if (daysUntilDue < 0) {
    const overdueDays = Math.abs(daysUntilDue);
    return Math.min(45, 35 + overdueDays * 2);
  }
  if (daysUntilDue === 0) return 30;
  if (daysUntilDue === 1) return 24;
  if (daysUntilDue <= 3) return 16;
  if (daysUntilDue <= 7) return 8;
  return 0;
}

function getQuantityFactor(quantity) {
  const safeQty = Math.max(1, Number(quantity) || 1);
  return Math.min(10, Math.floor(Math.log10(safeQty) * 4));
}

function getStatusModifier(status) {
  if (status === 'in_progress') return 5;
  if (status === 'on_hold') return -10;
  return 0;
}

export function getPriorityBand(score, status) {
  if (isTerminalStatus(status) || score <= 0) return 'none';
  if (score >= 80) return 'critical';
  if (score >= 60) return 'high';
  if (score >= 35) return 'medium';
  return 'low';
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
