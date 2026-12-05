import { isTerminalStatus } from './statusTransitions.js';

/** "Due soon": active orders due from today up to this many days out. */
export const DUE_SOON_DAYS = 7;
export const DUE_FILTERS = Object.freeze(['all', 'overdue', 'due_soon']);
/** How many flagged orders the summary lists; `count` still covers all of them. */
export const ATTENTION_LIST_LIMIT = 5;

/**
 * Whether a scored order (see calculatePriorityDetails) passes the due-date filter.
 *
 * @param {{ status: string, days_until_due: number, is_overdue: boolean }} order
 * @param {'all' | 'overdue' | 'due_soon' | undefined} due
 */
export function matchesDueFilter(order, due) {
  if (due === 'overdue') return order.is_overdue;
  if (due === 'due_soon') {
    return !isTerminalStatus(order.status) && order.days_until_due >= 0 && order.days_until_due <= DUE_SOON_DAYS;
  }
  return true;
}

/**
 * Why an active order needs a planner's attention: it is overdue, on hold, or in the
 * critical priority band. Finished orders never do.
 *
 * @returns {('overdue' | 'on_hold' | 'critical')[]}
 */
export function getAttentionReasons(order) {
  if (isTerminalStatus(order.status)) return [];
  const reasons = [];
  if (order.is_overdue) reasons.push('overdue');
  if (order.status === 'on_hold') reasons.push('on_hold');
  if (order.priority_band === 'critical') reasons.push('critical');
  return reasons;
}

/**
 * Every order needing attention, counted, and the `limit` most urgent of them: highest
 * priority score first, then the earliest due date.
 */
export function buildAttentionList(orders, limit = ATTENTION_LIST_LIMIT) {
  const flagged = orders
    .map((order) => ({ order, reasons: getAttentionReasons(order) }))
    .filter(({ reasons }) => reasons.length > 0)
    .sort(
      (a, b) =>
        b.order.priority_score - a.order.priority_score ||
        a.order.days_until_due - b.order.days_until_due ||
        a.order.id - b.order.id,
    );

  return {
    count: flagged.length,
    orders: flagged.slice(0, limit).map(({ order, reasons }) => ({
      id: order.id,
      order_number: order.order_number,
      product_name: order.product_name,
      status: order.status,
      due_date: order.due_date,
      days_until_due: order.days_until_due,
      priority_score: order.priority_score,
      priority_band: order.priority_band,
      progress_percent: order.progress_percent,
      reasons,
    })),
  };
}
