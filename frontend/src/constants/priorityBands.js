/**
 * Priority levels the API derives from the priority score, highest first, with the lowest
 * score in each. Mirrors PRIORITY_BANDS in backend/src/domain/priorityScore.js; the API
 * sends the level as `priority_band`, so these are used for display only.
 */
export const PRIORITY_BANDS = Object.freeze([
  Object.freeze({ value: 'critical', label: 'Critical', minScore: 80 }),
  Object.freeze({ value: 'high', label: 'High', minScore: 60 }),
  Object.freeze({ value: 'medium', label: 'Medium', minScore: 35 }),
  Object.freeze({ value: 'low', label: 'Low', minScore: 1 }),
]);

/** Completed and cancelled orders are not ranked (the API sends score 0, band 'none'). */
export const UNRANKED_BAND = Object.freeze({ value: 'none', label: 'Not ranked' });

/** @returns {string} the display label for a `priority_band` value. */
export function priorityBandLabel(band) {
  if (band === UNRANKED_BAND.value) return UNRANKED_BAND.label;
  return PRIORITY_BANDS.find((option) => option.value === band)?.label ?? band;
}
