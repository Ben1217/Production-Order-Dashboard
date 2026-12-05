import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

/** node:sqlite returns rows with a null prototype; callers get ordinary objects. */
function toPlainRow(row) {
  return row ? { ...row } : null;
}

function createStatements(database) {
  return {
    dialect: 'sqlite',
    async all(sql, params = []) {
      return database.prepare(sql).all(...params).map(toPlainRow);
    },
    async get(sql, params = []) {
      return toPlainRow(database.prepare(sql).get(...params));
    },
    async run(sql, params = []) {
      const result = database.prepare(sql).run(...params);
      return { changes: Number(result.changes) };
    },
    async exec(sql) {
      database.exec(sql);
    },
  };
}

/**
 * The SQL client interface for SQLite (see SqlClient in src/config/database.js), with `?` placeholders.
 *
 * node:sqlite has one connection, so a statement sent while a transaction is open would
 * otherwise run inside that transaction and be rolled back with it. Every top-level call
 * therefore waits in one queue, and a transaction holds the queue until it commits or
 * rolls back. Statements are synchronous and fast, so the queue costs almost nothing.
 *
 * @param {DatabaseSync} database
 */
export function createSqliteClient(database) {
  const statements = createStatements(database);
  let queue = Promise.resolve();

  /** Runs `task` after every task queued before it has finished. */
  function enqueue(task) {
    const result = queue.then(task);
    // The next task waits for this one to settle, whether it succeeded or failed; the
    // failure itself still reaches this task's caller through `result`.
    queue = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  async function runTransaction(callback) {
    database.exec('BEGIN IMMEDIATE');
    const tx = { ...statements, transaction: (inner) => inner(tx) };
    try {
      const result = await callback(tx);
      database.exec('COMMIT');
      return result;
    } catch (error) {
      // SQLite has already ended the transaction after some failures; then there is
      // nothing to roll back, and the original error is the one worth reporting.
      if (database.isTransaction !== false) {
        try {
          database.exec('ROLLBACK');
        } catch {
          // No transaction left to roll back; `error` is rethrown below.
        }
      }
      throw error;
    }
  }

  return {
    dialect: 'sqlite',
    all: (sql, params) => enqueue(() => statements.all(sql, params)),
    get: (sql, params) => enqueue(() => statements.get(sql, params)),
    run: (sql, params) => enqueue(() => statements.run(sql, params)),
    exec: (sql) => enqueue(() => statements.exec(sql)),
    /** Runs `callback(tx)` in one transaction: committed if it resolves, rolled back if it throws. */
    transaction: (callback) => enqueue(() => runTransaction(callback)),
    close: () => enqueue(() => database.close()),
  };
}

/**
 * Opens (creating if needed) the SQLite database at `dbPath`, an absolute path or
 * ':memory:', and returns its SQL client.
 *
 * @param {string} dbPath
 */
export function openSqliteClient(dbPath) {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const database = new DatabaseSync(dbPath);
  if (dbPath !== ':memory:') {
    database.exec('PRAGMA journal_mode = WAL;');
  }
  database.exec('PRAGMA foreign_keys = ON;');
  database.exec('PRAGMA busy_timeout = 5000;');

  return createSqliteClient(database);
}
