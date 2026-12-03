import { describe, expect, it } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { errorHandler } from '../src/middleware/errorHandler.js';

function createResponseRecorder() {
  return {
    statusCode: null,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

/** Runs a statement that violates a real SQLite constraint and returns the thrown error. */
function captureSqliteError(setupSql, failingSql) {
  const db = new DatabaseSync(':memory:');
  try {
    db.exec(setupSql);
    db.exec(failingSql);
  } catch (error) {
    return error;
  } finally {
    db.close();
  }
  throw new Error('Expected the SQL to fail.');
}

describe('errorHandler', () => {
  it('maps a SQLite UNIQUE constraint violation to 409 DUPLICATE_ORDER_NUMBER', () => {
    const error = captureSqliteError(
      'CREATE TABLE t (order_number TEXT UNIQUE); INSERT INTO t VALUES (\'PO-1\');',
      'INSERT INTO t VALUES (\'PO-1\');',
    );
    const res = createResponseRecorder();

    errorHandler(error, {}, res, () => {});

    expect(res.statusCode).toBe(409);
    expect(res.body.error.code).toBe('DUPLICATE_ORDER_NUMBER');
  });

  it('does not treat other SQLite constraint failures as duplicates', () => {
    const error = captureSqliteError(
      'CREATE TABLE t (quantity INTEGER CHECK (quantity > 0));',
      'INSERT INTO t VALUES (0);',
    );
    const res = createResponseRecorder();

    errorHandler(error, {}, res, () => {});

    expect(res.statusCode).toBe(500);
    expect(res.body.error).toEqual({
      code: 'INTERNAL_ERROR',
      message: 'An unexpected server error occurred.',
      details: null,
    });
  });

  it('does not match on error message text alone', () => {
    const res = createResponseRecorder();

    errorHandler(new Error('UNIQUE constraint failed: something'), {}, res, () => {});

    expect(res.statusCode).toBe(500);
  });

  it('passes through client errors from the body parser with their own status', () => {
    // Same shape as the http-errors body-parser throws for an unsupported Content-Encoding.
    const error = Object.assign(new Error('unsupported content encoding "compress"'), {
      status: 415,
      statusCode: 415,
      expose: true,
      type: 'encoding.unsupported',
    });
    const res = createResponseRecorder();

    errorHandler(error, {}, res, () => {});

    expect(res.statusCode).toBe(415);
    expect(res.body.error).toEqual({
      code: 'BAD_REQUEST',
      message: 'unsupported content encoding "compress"',
      details: null,
    });
  });
});
