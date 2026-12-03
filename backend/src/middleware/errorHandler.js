import { ZodError } from 'zod';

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
    const details = err.issues.map((issue) => ({
      path: issue.path.join('.') || 'body',
      message: issue.message,
    }));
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

  if (typeof err?.statusCode === 'number' && err?.code) {
    return res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
        details: err.details ?? null,
      },
    });
  }

  if (typeof err?.message === 'string' && err.message.includes('UNIQUE constraint failed')) {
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
