/**
 * The due-date filter. Mirrors DUE_FILTERS and DUE_SOON_DAYS in
 * backend/src/domain/dashboard.js, which applies it.
 */
export const DUE_SOON_DAYS = 7;

export const DUE_FILTER_ALL = 'all';

export const DUE_FILTER_OPTIONS = Object.freeze([
  Object.freeze({ value: DUE_FILTER_ALL, label: 'Any due date' }),
  Object.freeze({ value: 'overdue', label: 'Overdue' }),
  Object.freeze({ value: 'due_soon', label: `Due within ${DUE_SOON_DAYS} days` }),
]);
