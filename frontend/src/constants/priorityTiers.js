/**
 * Priority tiers, most urgent first, with display labels.
 * Mirrors PRIORITY_TIERS in backend/src/domain/priorityScore.js.
 */
export const PRIORITY_TIER_OPTIONS = Object.freeze([
  Object.freeze({ value: 'urgent', label: 'Urgent' }),
  Object.freeze({ value: 'high', label: 'High' }),
  Object.freeze({ value: 'normal', label: 'Normal' }),
  Object.freeze({ value: 'low', label: 'Low' }),
]);

export const PRIORITY_TIER_VALUES = Object.freeze(PRIORITY_TIER_OPTIONS.map((option) => option.value));

export const DEFAULT_PRIORITY_TIER = 'normal';
