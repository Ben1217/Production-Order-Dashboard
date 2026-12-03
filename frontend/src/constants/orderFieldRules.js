/**
 * Field limits for production orders.
 * Mirrors the Zod schemas in backend/src/validation/order.schemas.js. The server stays the
 * source of truth and re-validates every request; these give users instant feedback.
 */
export const ORDER_FIELD_RULES = Object.freeze({
  productName: Object.freeze({ min: 2, max: 120 }),
  sku: Object.freeze({ min: 2, max: 40 }),
  workstation: Object.freeze({ min: 2, max: 80 }),
  quantity: Object.freeze({ min: 1, max: 1_000_000 }),
  notes: Object.freeze({ max: 500 }),
  orderNumber: Object.freeze({ max: 32, pattern: /^[A-Z0-9][A-Z0-9-]{2,31}$/ }),
});
