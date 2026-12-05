import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MIGRATIONS, migrate } from '../src/db/migrations.js';
import { openSqliteClient } from '../src/db/sqliteClient.js';
import { TEST_DIALECT, createEmptyTestDatabase } from './helpers/testDatabase.js';

const NOW = '2026-12-05T08:00:00.000Z';

async function insertOrder(db, overrides = {}) {
  const order = {
    order_number: 'PO-T-1',
    product_name: 'Bracket',
    sku: '',
    quantity: 100,
    workstation: '',
    priority_tier: 'normal',
    status: 'pending',
    due_date: '2026-12-10',
    notes: '',
    completed_quantity: 0,
    ...overrides,
  };
  return db.get(
    `INSERT INTO production_orders (order_number, product_name, sku, quantity, workstation, priority_tier,
       status, due_date, notes, completed_quantity, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
    [
      order.order_number, order.product_name, order.sku, order.quantity, order.workstation,
      order.priority_tier, order.status, order.due_date, order.notes, order.completed_quantity, NOW, NOW,
    ],
  );
}

describe(`migrations (${TEST_DIALECT})`, () => {
  let db;

  beforeEach(async () => {
    db = await createEmptyTestDatabase();
  });

  afterEach(async () => {
    await db.close();
  });

  it('creates the schema on an empty database and records every migration', async () => {
    const applied = await migrate(db);

    expect(applied).toEqual(MIGRATIONS.map((migration) => migration.version));
    const versions = await db.all('SELECT version FROM schema_migrations ORDER BY version');
    expect(versions.map((row) => Number(row.version))).toEqual(applied);
    await expect(insertOrder(db)).resolves.toMatchObject({ id: 1 });
  });

  it('applies nothing the second time', async () => {
    await migrate(db);

    expect(await migrate(db)).toEqual([]);
  });

  it('rejects a completed quantity that is negative or above the order quantity', async () => {
    await migrate(db);

    await expect(insertOrder(db, { completed_quantity: 101 })).rejects.toThrow();
    await expect(insertOrder(db, { order_number: 'PO-T-2', completed_quantity: -1 })).rejects.toThrow();
    await expect(insertOrder(db, { order_number: 'PO-T-3', completed_quantity: 100 })).resolves.toBeTruthy();
  });

  it("deletes an order's activity together with the order", async () => {
    await migrate(db);
    const { id } = await insertOrder(db);
    await db.run(
      "INSERT INTO order_activity (order_id, event_type, actor, details, created_at) VALUES (?, 'created', 'planner', '{}', ?)",
      [id, NOW],
    );

    await db.run('DELETE FROM production_orders WHERE id = ?', [id]);

    expect(await db.all('SELECT id FROM order_activity')).toEqual([]);
  });

  it('accepts only known activity types', async () => {
    await migrate(db);
    const { id } = await insertOrder(db);

    await expect(
      db.run(
        "INSERT INTO order_activity (order_id, event_type, actor, details, created_at) VALUES (?, 'renamed', '', '{}', ?)",
        [id, NOW],
      ),
    ).rejects.toThrow();
  });
});

/** The schema.sql that databases created before migrations existed were built from. */
const LEGACY_SCHEMA = `
CREATE TABLE IF NOT EXISTS production_orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_number TEXT NOT NULL UNIQUE,
  product_name TEXT NOT NULL,
  sku TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  workstation TEXT NOT NULL,
  priority_tier TEXT NOT NULL DEFAULT 'normal' CHECK (priority_tier IN ('low', 'normal', 'high', 'urgent')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'in_progress', 'on_hold', 'completed', 'cancelled')),
  due_date TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  started_at TEXT,
  completed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_production_orders_status ON production_orders (status);
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
INSERT INTO production_orders (order_number, product_name, sku, quantity, workstation, status, due_date, created_at)
  VALUES ('PO-OLD-1', 'Old Housing', 'SKU-1', 120, 'Line A', 'in_progress', '2026-12-01', '2026-11-30T09:00:00.000Z'),
         ('PO-OLD-2', 'Old Flange', 'SKU-2', 80, 'Line B', 'completed', '2026-11-28', '2026-11-20T09:00:00.000Z');
INSERT INTO users (username, password_hash) VALUES ('planner', '$2b$04$hash');
`;

describe('migrations on a database created before migrations existed (sqlite)', () => {
  it('keeps every order and account, and fills in progress and history', async () => {
    const db = openSqliteClient(':memory:');
    await db.exec(LEGACY_SCHEMA);

    await migrate(db);

    const orders = await db.all(
      'SELECT order_number, quantity, completed_quantity, status FROM production_orders ORDER BY id',
    );
    expect(orders).toEqual([
      { order_number: 'PO-OLD-1', quantity: 120, completed_quantity: 0, status: 'in_progress' },
      // A completed order is taken to have produced its full quantity.
      { order_number: 'PO-OLD-2', quantity: 80, completed_quantity: 80, status: 'completed' },
    ]);
    expect(await db.all('SELECT username FROM users')).toEqual([{ username: 'planner' }]);

    const history = await db.all(
      'SELECT order_id, event_type, actor, details, created_at FROM order_activity ORDER BY order_id',
    );
    expect(history).toEqual([
      { order_id: 1, event_type: 'created', actor: 'system', details: '{"source":"existing"}', created_at: '2026-11-30T09:00:00.000Z' },
      { order_id: 2, event_type: 'created', actor: 'system', details: '{"source":"existing"}', created_at: '2026-11-20T09:00:00.000Z' },
    ]);
    await db.close();
  });
});
