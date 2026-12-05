import { ZodError } from 'zod';

// node:sqlite reports constraint failures as ERR_SQLITE_ERROR with the extended result code.
const SQLITE_CONSTRAINT_UNIQUE = 2067;

// PostgreSQL's unique_violation, and the constraint behind production_orders.order_number UNIQUE.
const POSTGRES_UNIQUE_VIOLATION = '23505';
const ORDER_NUMBER_CONSTRAINT = 'production_orders_order_number_key';

/**
 * A duplicate order number that got past the service's own check (two requests at once).
 * On SQLite, order_number is the only UNIQUE column requests can write, so any unique
 * violation is one; PostgreSQL names the constraint, so it is matched exactly.
 */
function isUniqueConstraintError(err) {
  if (err?.code === 'ERR_SQLITE_ERROR') {
    return err.errcode === SQLITE_CONSTRAINT_UNIQUE;
  }
  return err?.code === POSTGRES_UNIQUE_VIOLATION && err?.constraint === ORDER_NUMBER_CONSTRAINT;
}

function isExposedClientError(err) {
  return err?.expose === true && Number.isInteger(err?.status) && err.status >= 400 && err.status < 500;
}

/**
 * Flattens a Zod issue into `{ path, message }` details. Unknown keys from strict schemas
 * become one detail per key so clients can point at the offending field.
 */
function toValidationDetails(issue) {
  if (issue.code === 'unrecognized_keys') {
    return issue.keys.map((key) => ({
      path: [...issue.path, key].join('.'),
      message: `Field "${key}" is not allowed.`,
    }));
  }
  return [{ path: issue.path.join('.') || 'body', message: issue.message }];
}

export class AppError extends Error {
  constructor(message, { statusCode = 500, code = 'APP_ERROR', details = null } = {}) {
    super(message);
    this.name = this.constructor.name;
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Resource not found.', details = null) {
    super(message, { statusCode: 404, code: 'NOT_FOUND', details });
  }
}

export class ConflictError extends AppError {
  constructor(message = 'Resource conflict.', code = 'CONFLICT', details = null) {
    super(message, { statusCode: 409, code, details });
  }
}

/** 401: missing, invalid or expired credentials. `code` says which. */
export class UnauthorizedError extends AppError {
  constructor(message = 'Sign in to continue.', code = 'AUTH_REQUIRED') {
    super(message, { statusCode: 401, code });
  }
}

export class ValidationError extends AppError {
  constructor(message = 'Validation failed.', details = null) {
    super(message, { statusCode: 400, code: 'VALIDATION_ERROR', details });
  }
}

export function notFoundHandler(req, res) {
  res.status(404).json({
    error: {
      code: 'ROUTE_NOT_FOUND',
      message: `Route ${req.method} ${req.originalUrl} does not exist.`,
      details: null,
    },
  });
}

export function errorHandler(err, _req, res, _next) {
  if (err instanceof ZodError) {
    const details = err.issues.flatMap(toValidationDetails);
    const firstMessage = details[0]?.message ?? 'Request validation failed.';
    return res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: firstMessage,
        details,
      },
    });
  }

  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({
      error: {
        code: 'INVALID_JSON',
        message: 'Malformed JSON request body.',
        details: null,
      },
    });
  }

  if (err?.type === 'entity.too.large') {
    return res.status(413).json({
      error: {
        code: 'PAYLOAD_TOO_LARGE',
        message: 'Request body is too large.',
        details: null,
      },
    });
  }

  // Other client errors raised by body-parser (http-errors) carry a 4xx status and
  // `expose: true`, meaning their message is safe to show, but no `code`.
  if (isExposedClientError(err)) {
    return res.status(err.status).json({
      error: {
        code: 'BAD_REQUEST',
        message: err.message,
        details: null,
      },
    });
  }

  if (typeof err?.statusCode === 'number' && err?.code) {
    return res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
        details: err.details ?? null,
      },
    });
  }

  if (isUniqueConstraintError(err)) {
    return res.status(409).json({
      error: {
        code: 'DUPLICATE_ORDER_NUMBER',
        message: 'An order with this order number already exists.',
        details: null,
      },
    });
  }

  if (process.env.NODE_ENV !== 'test') {
    console.error('[errorHandler]', err);
  }

  return res.status(500).json({
    error: {
      code: 'INTERNAL_ERROR',
      message: 'An unexpected server error occurred.',
      details: null,
    },
  });
}
