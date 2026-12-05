import { ORDER_FIELD_RULES as RULES } from '../constants/orderFieldRules.js';
import { PRIORITY_TIER_VALUES } from '../constants/priorityTiers.js';

/** Form fields in on-screen order; used to focus the first invalid field. */
export const ORDER_FORM_FIELDS = Object.freeze([
  'product_name',
  'sku',
  'order_number',
  'quantity',
  'workstation',
  'priority_tier',
  'due_date',
  'notes',
]);

const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const numberFormat = new Intl.NumberFormat('en-US');

/**
 * @param {unknown} value
 * @returns {boolean} true for a real calendar date in YYYY-MM-DD form.
 */
export function isValidIsoDate(value) {
  const match = ISO_DATE_PATTERN.exec(typeof value === 'string' ? value : '');
  if (!match) return false;

  const [year, month, day] = match.slice(1).map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

/**
 * Returns the UTC calendar date `days` from `now` as YYYY-MM-DD.
 * Due dates use UTC days on the server, so the form uses the same calendar.
 */
export function addDaysUtcIso(days, now = new Date()) {
  const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + days));
  return date.toISOString().slice(0, 10);
}

/** True when the due date is before today (UTC), i.e. the order will start out overdue. */
export function isPastDueDate(dueDate, now = new Date()) {
  return isValidIsoDate(dueDate) && dueDate < addDaysUtcIso(0, now);
}

function validateText(label, value, { min, max }) {
  const length = String(value ?? '').trim().length;
  if (length === 0) return `${label} is required.`;
  if (length < min) return `${label} must be at least ${min} characters.`;
  if (length > max) return `${label} must be at most ${max} characters.`;
  return null;
}

/** Like validateText, but a blank value is fine: the field may be left empty. */
function validateOptionalText(label, value, limits) {
  return String(value ?? '').trim() === '' ? null : validateText(label, value, limits);
}

function isBlank(value) {
  return value === '' || value === null || value === undefined;
}

/** @param {number} producedQuantity units already made; the quantity cannot go below them */
function validateQuantity(value, producedQuantity = 0) {
  if (isBlank(value)) return 'Quantity is required.';

  const quantity = Number(value);
  if (!Number.isInteger(quantity)) return 'Quantity must be a whole number.';
  if (quantity < RULES.quantity.min) return `Quantity must be at least ${RULES.quantity.min}.`;
  if (quantity > RULES.quantity.max) {
    return `Quantity cannot exceed ${numberFormat.format(RULES.quantity.max)}.`;
  }
  if (quantity < producedQuantity) {
    return `Quantity cannot be less than the ${numberFormat.format(producedQuantity)} units already produced.`;
  }
  return null;
}

/**
 * Checks a produced-units count against the order's planned quantity, as the API does.
 *
 * @param {unknown} value the count entered
 * @param {number} plannedQuantity the order's quantity
 * @returns {string | null} the problem, or null when the count is valid
 */
export function validateProducedQuantity(value, plannedQuantity) {
  if (isBlank(value)) return 'Enter the number of units produced so far.';

  const produced = Number(value);
  if (!Number.isInteger(produced)) return 'Produced quantity must be a whole number.';
  if (produced < 0) return 'Produced quantity cannot be negative.';
  if (produced > plannedQuantity) {
    return `Produced quantity cannot exceed the planned quantity of ${numberFormat.format(plannedQuantity)}.`;
  }
  return null;
}

function validateOrderNumber(value) {
  const orderNumber = String(value ?? '').trim().toUpperCase();
  if (orderNumber === '' || RULES.orderNumber.pattern.test(orderNumber)) return null;
  return 'Use 3-32 letters, digits, or hyphens, starting with a letter or digit.';
}

function validateDueDate(value) {
  if (!value) return 'Due date is required.';
  return isValidIsoDate(value) ? null : 'Enter a valid date.';
}

function validateNotes(value) {
  const length = String(value ?? '').trim().length;
  return length > RULES.notes.max ? `Notes must be at most ${RULES.notes.max} characters.` : null;
}

/**
 * Validates the create-order form against the same limits the API enforces.
 * Past due dates are allowed (late orders can be back-entered); the form warns instead.
 *
 * @param {Record<string, unknown>} form
 * @param {{ minQuantity?: number }} [options] when editing, the units already produced:
 *   the quantity cannot be lowered below them.
 * @returns {Record<string, string>} field -> message; empty when the form is valid.
 */
export function validateOrderForm(form, { minQuantity = 0 } = {}) {
  const checks = {
    product_name: validateText('Product name', form.product_name, RULES.productName),
    sku: validateOptionalText('SKU', form.sku, RULES.sku),
    order_number: validateOrderNumber(form.order_number),
    quantity: validateQuantity(form.quantity, minQuantity),
    workstation: validateOptionalText('Workstation', form.workstation, RULES.workstation),
    priority_tier: PRIORITY_TIER_VALUES.includes(form.priority_tier) ? null : 'Choose a priority tier.',
    due_date: validateDueDate(form.due_date),
    notes: validateNotes(form.notes),
  };

  return Object.fromEntries(Object.entries(checks).filter(([, message]) => message !== null));
}

/**
 * Builds the API payload from a valid form: trims text, uppercases codes, and leaves out a
 * blank order number so the server generates one.
 */
export function buildOrderPayload(form) {
  const payload = {
    product_name: form.product_name.trim(),
    sku: form.sku.trim().toUpperCase(),
    quantity: Number(form.quantity),
    workstation: form.workstation.trim(),
    priority_tier: form.priority_tier,
    due_date: form.due_date,
    notes: form.notes.trim(),
  };

  const orderNumber = String(form.order_number ?? '').trim().toUpperCase();
  return orderNumber ? { ...payload, order_number: orderNumber } : payload;
}

/**
 * The edits to send for an existing order: the fields whose cleaned-up value differs from
 * the saved order. The order number cannot be changed, so it is never included.
 *
 * @param {Record<string, unknown>} form a valid edit form
 * @param {Record<string, unknown>} original the order as loaded
 * @returns {Record<string, unknown>} only the changed fields; empty when nothing changed
 */
export function buildOrderChanges(form, original) {
  const { order_number: _orderNumber, ...edited } = buildOrderPayload(form);
  return Object.fromEntries(Object.entries(edited).filter(([field, value]) => value !== original[field]));
}

/**
 * Splits an API error into messages shown beside fields and one form-level message.
 *
 * @param {{ code?: string, message?: string, details?: unknown } | null} error
 * @param {{ fields?: readonly string[], fallbackMessage?: string }} [options] the form's
 *   fields (messages for other paths become the form-level message) and the message used
 *   when the server sent none.
 * @returns {{ fieldErrors: Record<string, string>, formError: string | null }}
 */
export function mapServerErrorToFields(
  error,
  { fields = ORDER_FORM_FIELDS, fallbackMessage = 'The order could not be created.' } = {},
) {
  if (!error) {
    return { fieldErrors: {}, formError: null };
  }

  if (error.code === 'DUPLICATE_ORDER_NUMBER') {
    return { fieldErrors: { order_number: error.message }, formError: null };
  }

  const details = error.code === 'VALIDATION_ERROR' && Array.isArray(error.details) ? error.details : [];
  const fieldDetails = details.filter((detail) => fields.includes(detail.path));
  const otherMessages = details
    .filter((detail) => !fields.includes(detail.path))
    .map((detail) => detail.message);

  // First message per field wins, matching the order the server reported them.
  const fieldErrors = Object.fromEntries(
    [...fieldDetails].reverse().map((detail) => [detail.path, detail.message]),
  );

  if (otherMessages.length > 0) {
    return { fieldErrors, formError: otherMessages.join(' ') };
  }
  if (fieldDetails.length > 0) {
    return { fieldErrors, formError: null };
  }
  return { fieldErrors, formError: error.message || fallbackMessage };
}
