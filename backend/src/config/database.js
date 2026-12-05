import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { migrate } from '../db/migrations.js';
import { openPostgresClient } from '../db/postgresClient.js';
import { openSqliteClient } from '../db/sqliteClient.js';

const BACKEND_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const DEFAULT_DB_PATH = './data/production-orders.db';

/**
 * The SQL client the repositories use. Both databases provide the same methods, and SQL
 * uses `?` placeholders for both (the PostgreSQL client numbers them):
 *
 *   dialect            'sqlite' | 'postgres'
 *   all(sql, params)   every matching row, as plain objects
 *   get(sql, params)   the first row, or null
 *   run(sql, params)   { changes }: how many rows the statement changed
 *   exec(sql)          one or more statements without parameters
 *   transaction(fn)    calls fn(tx), where tx has the same methods; commits when fn resolves,
 *                      rolls back when it throws, and returns what fn returned
 *   close()
 *
 * @typedef {{
 *   dialect: 'sqlite' | 'postgres',
 *   all: (sql: string, params?: unknown[]) => Promise<object[]>,
 *   get: (sql: string, params?: unknown[]) => Promise<object | null>,
 *   run: (sql: string, params?: unknown[]) => Promise<{ changes: number }>,
 *   exec: (sql: string) => Promise<void>,
 *   transaction: <T>(fn: (tx: SqlClient) => Promise<T>) => Promise<T>,
 *   close: () => Promise<void>,
 * }} SqlClient
 */

/** Resolves the SQLite database path relative to the backend folder. */
export function resolveDbPath(dbPath = process.env.DB_PATH || DEFAULT_DB_PATH) {
  if (dbPath === ':memory:') {
    return ':memory:';
  }
  return path.isAbsolute(dbPath) ? dbPath : path.resolve(BACKEND_ROOT, dbPath);
}

/**
 * Opens PostgreSQL when `databaseUrl` is set (production), otherwise the SQLite file at
 * `dbPath` (local development), and applies any pending migrations, keeping existing rows.
 *
 * @param {{ databaseUrl?: string | null, dbPath?: string }} [options]
 * @returns {Promise<SqlClient>}
 */
export async function openDatabase({ databaseUrl = null, dbPath } = {}) {
  const db = databaseUrl ? await openPostgresClient(databaseUrl) : openSqliteClient(resolveDbPath(dbPath));
  try {
    await migrate(db);
  } catch (error) {
    await db.close();
    throw error;
  }
  return db;
}
