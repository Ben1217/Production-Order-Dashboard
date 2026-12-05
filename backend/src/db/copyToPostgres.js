import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { openDatabase, resolveDbPath } from '../config/database.js';
import { migrate } from './migrations.js';
import { openSqliteClient } from './sqliteClient.js';

/** Rows per INSERT, far below PostgreSQL's limit of 65,535 parameters per statement. */
const BATCH_SIZE = 500;
const ORDER_COLUMNS = Object.freeze([
  'id',
  'order_number',
  'product_name',
  'sku',
  'quantity',
  'completed_quantity',
  'workstation',
  'priority_tier',
  'status',
  'due_date',
  'notes',
  'started_at',
  'completed_at',
  'created_at',
  'updated_at',
]);
const ACTIVITY_COLUMNS = Object.freeze(['id', 'order_id', 'event_type', 'actor', 'details', 'created_at']);
// Account ids are not referenced by other tables, so PostgreSQL numbers the accounts itself.
const USER_COLUMNS = Object.freeze(['username', 'password_hash', 'created_at', 'updated_at']);

async function insertRows(tx, table, columns, rows, conflictClause = '') {
  let inserted = 0;
  for (let start = 0; start < rows.length; start += BATCH_SIZE) {
    const batch = rows.slice(start, start + BATCH_SIZE);
    const rowPlaceholders = `(${columns.map(() => '?').join(', ')})`;
    const { changes } = await tx.run(
      `INSERT INTO ${table} (${columns.join(', ')}) VALUES ${batch.map(() => rowPlaceholders).join(', ')} ${conflictClause}`,
      batch.flatMap((row) => columns.map((column) => row[column])),
    );
    inserted += changes;
  }
  return inserted;
}

/** Moves a table's id counter past the copied ids, so new rows never reuse one. */
async function moveIdCounterPastCopiedRows(tx, table) {
  await tx.exec(
    `SELECT setval(pg_get_serial_sequence('${table}', 'id'), (SELECT COALESCE(MAX(id), 0) + 1 FROM ${table}), false)`,
  );
}

/**
 * Copies every production order and history entry from a SQLite database into a PostgreSQL
 * database without orders, keeping their ids, plus any sign-in account PostgreSQL does not
 * have yet. Both databases are migrated first, so a SQLite file from an earlier version of
 * the app can be copied. Runs in one transaction: on any failure PostgreSQL is unchanged.
 *
 * @param {import('../config/database.js').SqlClient} source SQLite
 * @param {import('../config/database.js').SqlClient} target PostgreSQL
 * @returns {Promise<{ production_orders: number, order_activity: number, users: number }>} rows copied
 */
export async function copySqliteToPostgres(source, target) {
  if (source.dialect !== 'sqlite' || target.dialect !== 'postgres') {
    throw new Error('copySqliteToPostgres copies from SQLite to PostgreSQL only.');
  }
  await migrate(source);
  await migrate(target);

  const orders = await source.all(`SELECT ${ORDER_COLUMNS.join(', ')} FROM production_orders ORDER BY id`);
  const activity = await source.all(`SELECT ${ACTIVITY_COLUMNS.join(', ')} FROM order_activity ORDER BY id`);
  const users = await source.all(`SELECT ${USER_COLUMNS.join(', ')} FROM users ORDER BY id`);

  return target.transaction(async (tx) => {
    const existing = await tx.get('SELECT COUNT(*) AS count FROM production_orders');
    if (Number(existing.count) > 0) {
      throw new Error(
        'The PostgreSQL database already has production orders, so nothing was copied. ' +
          'Copy into a database without orders (for example before the API first starts with SEED_ON_EMPTY=true).',
      );
    }

    const copied = {
      production_orders: await insertRows(tx, 'production_orders', ORDER_COLUMNS, orders),
      order_activity: await insertRows(tx, 'order_activity', ACTIVITY_COLUMNS, activity),
      // An account PostgreSQL already has (same username, any letter case) is kept as it is.
      users: await insertRows(tx, 'users', USER_COLUMNS, users, 'ON CONFLICT DO NOTHING'),
    };
    await moveIdCounterPastCopiedRows(tx, 'production_orders');
    await moveIdCounterPastCopiedRows(tx, 'order_activity');
    return copied;
  });
}

/** `npm run db:copy-to-postgres -- --from <sqlite file>`, with DATABASE_URL naming the target. */
async function runCli() {
  const { values } = parseArgs({
    args: process.argv.slice(2),
    options: { from: { type: 'string' } },
    strict: true,
    allowPositionals: false,
  });
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) {
    throw new Error('Set DATABASE_URL to the PostgreSQL database to copy into.');
  }
  const sourcePath = resolveDbPath(values.from);
  if (!fs.existsSync(sourcePath)) {
    throw new Error(`No SQLite database at ${sourcePath}.`);
  }

  const source = openSqliteClient(sourcePath);
  try {
    const target = await openDatabase({ databaseUrl });
    try {
      const copied = await copySqliteToPostgres(source, target);
      console.log(
        `Copied ${copied.production_orders} orders, ${copied.order_activity} history entries and ` +
          `${copied.users} sign-in accounts from ${sourcePath} to PostgreSQL.`,
      );
    } finally {
      await target.close();
    }
  } finally {
    await source.close();
  }
}

const isDirectExecution =
  process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (isDirectExecution) {
  runCli().catch((err) => {
    console.error(`Copy failed: ${err.message}`);
    process.exitCode = 1;
  });
}
