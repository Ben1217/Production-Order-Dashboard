import { z } from 'zod';
import {
  ORDER_STATUSES,
  STATUS_FILTER_ALL,
  toStatusFilterList,
} from '../domain/statusTransitions.js';
import { PRIORITY_TIERS, parseIsoDateToUtcMs } from '../domain/priorityScore.js';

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

const skuSchema = z
  .string()
  .trim()
  .min(2, 'SKU must be at least 2 characters.')
  .max(40, 'SKU must be at most 40 characters.')
  .transform((val) => val.toUpperCase());

export const orderIdParamSchema = z.object({
  id: z.coerce.number().int().positive('Order ID must be a positive integer.'),
});

export const createOrderSchema = z.object({
  order_number: z.preprocess(
    (val) => (typeof val === 'string' && val.trim() === '' ? undefined : val),
    orderNumberSchema.optional(),
  ),
  product_name: z
    .string()
    .trim()
    .min(2, 'Product name must be at least 2 characters.')
    .max(120, 'Product name must be at most 120 characters.'),
  sku: skuSchema,
  quantity: z.coerce
    .number()
    .int('Quantity must be a whole number.')
    .min(1, 'Quantity must be at least 1.')
    .max(1_000_000, 'Quantity cannot exceed 1,000,000.'),
  workstation: z
    .string()
    .trim()
    .min(2, 'Workstation must be at least 2 characters.')
    .max(80, 'Workstation must be at most 80 characters.'),
  priority_tier: z.enum(PRIORITY_TIERS).optional().default('normal'),
  due_date: isoDateString,
  notes: z.string().trim().max(500, 'Notes must be at most 500 characters.').optional().default(''),
});

export const updateOrderSchema = z
  .object({
    product_name: z
      .string()
      .trim()
      .min(2, 'Product name must be at least 2 characters.')
      .max(120, 'Product name must be at most 120 characters.')
      .optional(),
    sku: skuSchema.optional(),
    quantity: z.coerce
      .number()
      .int('Quantity must be a whole number.')
      .min(1, 'Quantity must be at least 1.')
      .max(1_000_000, 'Quantity cannot exceed 1,000,000.')
      .optional(),
    workstation: z
      .string()
      .trim()
      .min(2, 'Workstation must be at least 2 characters.')
      .max(80, 'Workstation must be at most 80 characters.')
      .optional(),
    priority_tier: z.enum(PRIORITY_TIERS).optional(),
    due_date: isoDateString.optional(),
    notes: z.string().trim().max(500, 'Notes must be at most 500 characters.').optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one editable field must be provided.',
  });

export const updateStatusSchema = z.object({
  status: z.enum(ORDER_STATUSES, {
    errorMap: () => ({
      message: `Status must be one of: ${ORDER_STATUSES.join(', ')}.`,
    }),
  }),
});

const STATUS_FILTER_MESSAGE = `Status filter must be "${STATUS_FILTER_ALL}" or a comma-separated list of: ${ORDER_STATUSES.join(', ')}.`;

/**
 * Splits `?status=a,b` and repeated `?status=a&status=b` query values into trimmed tokens.
 * Non-string input (e.g. `?status[key]=a`) is passed through so the array schema rejects it.
 */
function splitStatusQuery(value) {
  if (value === undefined) {
    return [];
  }

  const rawValues = Array.isArray(value) ? value : [value];
  if (!rawValues.every((item) => typeof item === 'string')) {
    return value;
  }

  return rawValues
    .flatMap((item) => item.split(','))
    .map((item) => item.trim())
    .filter((item) => item !== '');
}

const statusFilterSchema = z
  .preprocess(
    splitStatusQuery,
    z.array(
      z.enum([STATUS_FILTER_ALL, ...ORDER_STATUSES], {
        errorMap: () => ({ message: STATUS_FILTER_MESSAGE }),
      }),
      { invalid_type_error: STATUS_FILTER_MESSAGE },
    ),
  )
  .transform(toStatusFilterList);

export const listOrdersQuerySchema = z.object({
  status: statusFilterSchema,
  priority_tier: z.enum(['all', ...PRIORITY_TIERS]).optional().default('all'),
  workstation: z.string().trim().max(80).optional(),
  search: z.string().trim().max(100).optional(),
  sortBy: z
    .enum(['priority_score', 'due_date', 'created_at', 'quantity', 'order_number'])
    .optional()
    .default('priority_score'),
  sortDir: z.enum(['asc', 'desc']).optional(),
});
