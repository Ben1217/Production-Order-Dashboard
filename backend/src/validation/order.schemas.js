import { z } from 'zod';
import {
  ORDER_STATUSES,
  STATUS_FILTER_ALL,
  toStatusFilterList,
} from '../domain/statusTransitions.js';
import { PRIORITY_TIERS, parseIsoDateToUtcMs } from '../domain/priorityScore.js';
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE } from '../domain/pagination.js';
import { DUE_FILTERS } from '../domain/dashboard.js';

// ---------------------------------------------------------------------------
// Field rules shared by the create and update schemas.
// The frontend mirrors these limits in frontend/src/constants/orderFieldRules.js.
// ---------------------------------------------------------------------------

const isoDateString = z
  .string()
  .trim()
  .refine((val) => {
    try {
      parseIsoDateToUtcMs(val);
      return true;
    } catch {
      return false;
    }
  }, 'Due date must be a valid calendar date in YYYY-MM-DD format.');

const orderNumberSchema = z
  .string()
  .trim()
  .transform((val) => val.toUpperCase())
  .refine(
    (val) => /^[A-Z0-9][A-Z0-9-]{2,31}$/.test(val),
    'Order number must be 3-32 uppercase alphanumeric or hyphen characters.',
  );

/**
 * PostgreSQL text cannot hold the NUL character (U+0000), so text that reaches SQL refuses it
 * here, giving the same 400 on both databases instead of a database error.
 */
function withoutNul(textSchema, label) {
  return textSchema.refine((val) => !val.includes('\u0000'), `${label} cannot contain a null character.`);
}

const productNameSchema = withoutNul(
  z
    .string()
    .trim()
    .min(2, 'Product name must be at least 2 characters.')
    .max(120, 'Product name must be at most 120 characters.'),
  'Product name',
);

/**
 * SKU and workstation are optional: the brief's order only needs a product, a quantity and a
 * due date. A blank value is stored as '' (the columns are NOT NULL); any other value must
 * meet the length rule.
 */
function optionalTextSchema({ label, minLength, maxLength }) {
  return withoutNul(
    z
      .string()
      .trim()
      .max(maxLength, `${label} must be at most ${maxLength} characters.`)
      .refine(
        (val) => val === '' || val.length >= minLength,
        `${label} must be at least ${minLength} characters.`,
      ),
    label,
  );
}

const skuSchema = optionalTextSchema({ label: 'SKU', minLength: 2, maxLength: 40 }).transform((val) =>
  val.toUpperCase(),
);

/**
 * Converts a string of plain digits (query strings and route params are always strings) to a
 * number and leaves anything else unchanged. Unlike `z.coerce.number()`, this means
 * `z.number()` rejects `true`, `[5]`, `"1e3"`, `"0x10"` and `""` instead of turning them into numbers.
 */
function digitStringToNumber(value) {
  return typeof value === 'string' && /^\d+$/.test(value.trim()) ? Number(value) : value;
}

function fromDigits(numberSchema) {
  return z.preprocess(digitStringToNumber, numberSchema);
}

const QUANTITY_MESSAGE = 'Quantity must be a whole number.';

const quantitySchema = fromDigits(
  z
    .number({ invalid_type_error: QUANTITY_MESSAGE, required_error: 'Quantity is required.' })
    .int(QUANTITY_MESSAGE)
    .min(1, 'Quantity must be at least 1.')
    .max(1_000_000, 'Quantity cannot exceed 1,000,000.'),
);

const COMPLETED_QUANTITY_MESSAGE = 'Produced quantity must be a whole number.';

// Units made so far. Whether it fits the order (at most its quantity, and only once the
// order is started) depends on the stored order, so the service checks that part.
const completedQuantitySchema = fromDigits(
  z
    .number({ invalid_type_error: COMPLETED_QUANTITY_MESSAGE })
    .int(COMPLETED_QUANTITY_MESSAGE)
    .min(0, 'Produced quantity cannot be negative.')
    .max(1_000_000, 'Produced quantity cannot exceed 1,000,000.'),
);

const workstationSchema = optionalTextSchema({ label: 'Workstation', minLength: 2, maxLength: 80 });

const priorityTierSchema = z.enum(PRIORITY_TIERS, {
  errorMap: () => ({ message: `Priority tier must be one of: ${PRIORITY_TIERS.join(', ')}.` }),
});

const notesSchema = withoutNul(z.string().trim().max(500, 'Notes must be at most 500 characters.'), 'Notes');

function blankToUndefined(val) {
  return typeof val === 'string' && val.trim() === '' ? undefined : val;
}

// ---------------------------------------------------------------------------
// Request schemas
// ---------------------------------------------------------------------------

const ORDER_ID_MESSAGE = 'Order ID must be a positive integer.';
/** The largest id an order can have: PostgreSQL's INTEGER, the type of the id column there. */
const MAX_ORDER_ID = 2_147_483_647;

export const orderIdParamSchema = z.object({
  id: fromDigits(
    z
      .number({ invalid_type_error: ORDER_ID_MESSAGE, required_error: ORDER_ID_MESSAGE })
      .int(ORDER_ID_MESSAGE)
      .positive(ORDER_ID_MESSAGE)
      .max(MAX_ORDER_ID, ORDER_ID_MESSAGE),
  ),
});

// Bodies are strict: an unknown field (e.g. `status`) is a client mistake, so it is
// rejected with 400 instead of being silently dropped.
export const createOrderSchema = z
  .object({
    order_number: z.preprocess(blankToUndefined, orderNumberSchema.optional()),
    product_name: productNameSchema,
    sku: skuSchema.default(''),
    quantity: quantitySchema,
    workstation: workstationSchema.default(''),
    priority_tier: priorityTierSchema.default('normal'),
    due_date: isoDateString,
    notes: notesSchema.default(''),
  })
  .strict();

const orderStatusSchema = z.enum(ORDER_STATUSES, {
  errorMap: () => ({
    message: `Status must be one of: ${ORDER_STATUSES.join(', ')}.`,
  }),
});

// PATCH /api/orders/:id changes the status, the editable details, or both in one request.
export const updateOrderSchema = z
  .object({
    status: orderStatusSchema.optional(),
    product_name: productNameSchema.optional(),
    sku: skuSchema.optional(),
    quantity: quantitySchema.optional(),
    completed_quantity: completedQuantitySchema.optional(),
    workstation: workstationSchema.optional(),
    priority_tier: priorityTierSchema.optional(),
    due_date: isoDateString.optional(),
    notes: notesSchema.optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Provide a status or at least one editable field.',
  });

export const updateStatusSchema = z.object({
  status: orderStatusSchema,
});

const STATUS_FILTER_VALUES = [STATUS_FILTER_ALL, ...ORDER_STATUSES];
const STATUS_FILTER_MESSAGE = `Status filter must be "${STATUS_FILTER_ALL}" or a comma-separated list of: ${ORDER_STATUSES.join(', ')}.`;

/**
 * Splits `?status=a,b` and repeated `?status=a&status=b` query values into distinct trimmed tokens.
 * Non-string input (e.g. `?status[key]=a`) is passed through so the array schema rejects it.
 *
 * A valid filter never has more distinct tokens than STATUS_FILTER_VALUES, so a longer list
 * must contain an unknown value. It is cut to one token over the limit before Zod runs: the
 * `.max()` check still rejects it, but Zod reports a handful of issues instead of one per
 * submitted value (Zod 3 checks every array element; see GHSA-mrhx-c7xc-m3w5).
 */
function splitStatusQuery(value) {
  if (value === undefined) {
    return [];
  }

  const rawValues = Array.isArray(value) ? value : [value];
  if (!rawValues.every((item) => typeof item === 'string')) {
    return value;
  }

  const tokens = rawValues
    .flatMap((item) => item.split(','))
    .map((item) => item.trim())
    .filter((item) => item !== '');

  return [...new Set(tokens)].slice(0, STATUS_FILTER_VALUES.length + 1);
}

const statusFilterSchema = z
  .preprocess(
    splitStatusQuery,
    z
      .array(
        z.enum(STATUS_FILTER_VALUES, {
          errorMap: () => ({ message: STATUS_FILTER_MESSAGE }),
        }),
        { invalid_type_error: STATUS_FILTER_MESSAGE },
      )
      .max(STATUS_FILTER_VALUES.length, STATUS_FILTER_MESSAGE),
  )
  .transform(toStatusFilterList);

const PAGE_MESSAGE = 'Page must be a whole number of 1 or more.';
const PAGE_SIZE_MESSAGE = `Page size must be a whole number from 1 to ${MAX_PAGE_SIZE}.`;

export const listOrdersQuerySchema = z.object({
  status: statusFilterSchema,
  priority_tier: z.enum(['all', ...PRIORITY_TIERS]).optional().default('all'),
  // Due-date window: overdue, or due within DUE_SOON_DAYS (see src/domain/dashboard.js).
  due: z.enum(DUE_FILTERS).optional().default('all'),
  workstation: withoutNul(z.string().trim().max(80), 'Workstation').optional(),
  search: withoutNul(z.string().trim().max(100), 'Search').optional(),
  sortBy: z
    .enum(['priority_score', 'due_date', 'created_at', 'quantity', 'order_number'])
    .optional()
    .default('priority_score'),
  sortDir: z.enum(['asc', 'desc']).optional(),
  page: fromDigits(
    z
      .number({ invalid_type_error: PAGE_MESSAGE })
      .int(PAGE_MESSAGE)
      .min(1, PAGE_MESSAGE)
      .max(Number.MAX_SAFE_INTEGER, PAGE_MESSAGE),
  ).default(1),
  pageSize: fromDigits(
    z
      .number({ invalid_type_error: PAGE_SIZE_MESSAGE })
      .int(PAGE_SIZE_MESSAGE)
      .min(1, PAGE_SIZE_MESSAGE)
      .max(MAX_PAGE_SIZE, PAGE_SIZE_MESSAGE),
  ).default(DEFAULT_PAGE_SIZE),
});
