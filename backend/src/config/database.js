import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const BACKEND_ROOT = path.resolve(__dirname, '../..');
const SCHEMA_PATH = path.resolve(__dirname, '../db/schema.sql');

/**
 * Resolves the target SQLite database path relative to the backend root.
 */
export function resolveDbPath(dbPath = process.env.DB_PATH || './data/production-orders.db') {
  if (dbPath === ':memory:') {
    return ':memory:';
  }
  return path.isAbsolute(dbPath) ? dbPath : path.resolve(BACKEND_ROOT, dbPath);
}

/**
 * Opens a node:sqlite DatabaseSync connection, configures pragmas,
 * and applies schema.sql idempotently.
 */
export function createDatabase(dbPath) {
  const resolvedPath = resolveDbPath(dbPath);

  if (resolvedPath !== ':memory:') {
    fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
  }

  const db = new DatabaseSync(resolvedPath);
  if (resolvedPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
  }
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');

  const schemaSql = fs.readFileSync(SCHEMA_PATH, 'utf8');
  db.exec(schemaSql);

  return db;
}
