/**
 * Production order statuses in lifecycle order, with display metadata.
 * Mirrors ORDER_STATUSES in backend/src/domain/statusTransitions.js.
 */
export const ORDER_STATUS_OPTIONS = Object.freeze([
  Object.freeze({ value: 'pending', label: 'Pending', tone: 'pending' }),
  Object.freeze({ value: 'in_progress', label: 'In Progress', tone: 'in-progress' }),
  Object.freeze({ value: 'on_hold', label: 'On Hold', tone: 'on-hold' }),
  Object.freeze({ value: 'completed', label: 'Completed', tone: 'completed' }),
  Object.freeze({ value: 'cancelled', label: 'Cancelled', tone: 'cancelled' }),
]);

export const ORDER_STATUS_VALUES = Object.freeze(ORDER_STATUS_OPTIONS.map((option) => option.value));

/** Statuses of work that is still open on the shop floor. */
export const ACTIVE_STATUSES = Object.freeze(['pending', 'in_progress', 'on_hold']);

/**
 * @param {string} status
 * @returns {{ value: string, label: string, tone: string } | null}
 */
export function findStatusOption(status) {
  return ORDER_STATUS_OPTIONS.find((option) => option.value === status) ?? null;
}
