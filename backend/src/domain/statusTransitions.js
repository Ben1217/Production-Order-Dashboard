export const ORDER_STATUSES = Object.freeze([
  'pending',
  'in_progress',
  'on_hold',
  'completed',
  'cancelled',
]);

export const TERMINAL_STATUSES = Object.freeze(new Set(['completed', 'cancelled']));

export const ALLOWED_TRANSITIONS = Object.freeze({
  pending: Object.freeze(['in_progress', 'on_hold', 'cancelled']),
  in_progress: Object.freeze(['on_hold', 'completed', 'cancelled']),
  on_hold: Object.freeze(['in_progress', 'cancelled']),
  completed: Object.freeze([]),
  cancelled: Object.freeze([]),
});

/**
 * Primary one-click progression target used by StatusToggleButton.
 * Active orders advance through pending -> in_progress -> completed,
 * while paused orders resume back to in_progress.
 */
export const PRIMARY_TOGGLE_TARGET = Object.freeze({
  pending: 'in_progress',
  in_progress: 'completed',
  on_hold: 'in_progress',
  completed: null,
  cancelled: null,
});

export class InvalidTransitionError extends Error {
  constructor(fromStatus, toStatus) {
    const allowed = getAllowedNextStatuses(fromStatus);
    const allowedLabel = allowed.length > 0 ? allowed.join(', ') : 'none (terminal status)';
    super(`Cannot transition order from "${fromStatus}" to "${toStatus}". Allowed targets: ${allowedLabel}.`);
    this.name = 'InvalidTransitionError';
    this.code = 'INVALID_STATUS_TRANSITION';
    this.statusCode = 409;
    this.details = {
      fromStatus,
      toStatus,
      allowedTransitions: allowed,
    };
  }
}

export function isValidStatus(status) {
  return ORDER_STATUSES.includes(status);
}

export function isTerminalStatus(status) {
  return TERMINAL_STATUSES.has(status);
}

export const STATUS_FILTER_ALL = 'all';

/**
 * Normalizes a status filter into the de-duplicated list of statuses to match.
 * Accepts a single status, a list of statuses, 'all', or nothing.
 * An empty list means "do not filter by status"; 'all' anywhere in the input wins.
 *
 * @param {string | string[] | undefined | null} statusFilter
 * @returns {string[]}
 */
export function toStatusFilterList(statusFilter) {
  const values = Array.isArray(statusFilter) ? statusFilter : [statusFilter];
  const statuses = values.filter((status) => typeof status === 'string' && status !== '');

  if (statuses.includes(STATUS_FILTER_ALL)) {
    return [];
  }

  return [...new Set(statuses)];
}

export function getAllowedNextStatuses(status) {
  return ALLOWED_TRANSITIONS[status] ? [...ALLOWED_TRANSITIONS[status]] : [];
}

export function getPrimaryNextStatus(status) {
  return PRIMARY_TOGGLE_TARGET[status] ?? null;
}

export function canTransition(fromStatus, toStatus) {
  if (!isValidStatus(fromStatus) || !isValidStatus(toStatus)) {
    return false;
  }
  return ALLOWED_TRANSITIONS[fromStatus].includes(toStatus);
}

export function assertValidTransition(fromStatus, toStatus) {
  if (!canTransition(fromStatus, toStatus)) {
    throw new InvalidTransitionError(fromStatus, toStatus);
  }
}
