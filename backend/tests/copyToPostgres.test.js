import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { copySqliteToPostgres } from '../src/db/copyToPostgres.js';
import { migrate } from '../src/db/migrations.js';
import { openSqliteClient } from '../src/db/sqliteClient.js';
import { createEmptyTestDatabase } from './helpers/testDatabase.js';

const NOW = '2026-12-05T08:00:00.000Z';
const ORDER_SQL = `INSERT INTO production_orders (id, order_number, product_name, sku, quantity, completed_quantity,
  workstation, priority_tier, status, due_date, notes, started_at, completed_at, created_at, updated_at)
  VALUES (?, ?, 'Bracket', 'SKU-1', 100, ?, 'Line A', 'high', ?, '2026-12-10', 'note', ?, ?, ?, ?)`;

async function insertOrder(db, { id, orderNumber, status = 'pending', completedQuantity = 0 }) {
  const startedAt = status === 'pending' ? null : NOW;
  const completedAt = status === 'completed' ? NOW : null;
  await db.run(ORDER_SQL, [id, orderNumber, completedQuantity, status, startedAt, completedAt, NOW, NOW]);
}

async function tableRows(db, table) {
  return db.all(`SELECT * FROM ${table} ORDER BY id`);
}

describe('copySqliteToPostgres', () => {
  let source;
  let target;

  beforeEach(async () => {
    source = openSqliteClient(':memory:');
    await migrate(source);
    target = await createEmptyTestDatabase('postgres');
  });

  afterEach(async () => {
    await source.close();
    await target.close();
  });

  it('copies every order and history entry with its id, and new rows are numbered after them', async () => {
    await insertOrder(source, { id: 3, orderNumber: 'PO-OLD-3', status: 'in_progress', completedQuantity: 40 });
    await insertOrder(source, { id: 7, orderNumber: 'PO-OLD-7', status: 'completed', completedQuantity: 100 });
    await source.run(
      `INSERT INTO order_activity (order_id, event_type, actor, details, created_at)
       VALUES (3, 'created', 'planner', '{}', ?), (7, 'status_changed', 'planner', '{"from":"in_progress","to":"completed"}', ?)`,
      [NOW, NOW],
    );
    await source.run("INSERT INTO users (username, password_hash) VALUES ('planner', '$2b$04$hash')");

    const copied = await copySqliteToPostgres(source, target);

    expect(copied).toEqual({ production_orders: 2, order_activity: 2, users: 1 });
    expect(await tableRows(target, 'production_orders')).toEqual(await tableRows(source, 'production_orders'));
    expect(await tableRows(target, 'order_activity')).toEqual(await tableRows(source, 'order_activity'));
    expect(await target.all('SELECT username, password_hash FROM users')).toEqual([
      { username: 'planner', password_hash: '$2b$04$hash' },
    ]);

    const next = await target.get(
      `INSERT INTO production_orders (order_number, product_name, sku, quantity, workstation, due_date, created_at, updated_at)
       VALUES ('PO-NEW-2', 'Lid', 'SKU-2', 5, 'Line B', '2026-12-12', ?, ?) RETURNING id`,
      [NOW, NOW],
    );
    expect(next.id).toBeGreaterThan(7);
  });

  it('keeps a sign-in account that already exists in PostgreSQL', async () => {
    await source.run("INSERT INTO users (username, password_hash) VALUES ('planner', 'old-hash')");
    await migrate(target);
    await target.run("INSERT INTO users (username, password_hash) VALUES ('Planner', 'new-hash')");

    const copied = await copySqliteToPostgres(source, target);

    expect(copied.users).toBe(0);
    expect(await target.all('SELECT username, password_hash FROM users')).toEqual([
      { username: 'Planner', password_hash: 'new-hash' },
    ]);
  });

  it('refuses to copy into a database that already has orders, and changes nothing', async () => {
    await insertOrder(source, { id: 1, orderNumber: 'PO-OLD-1' });
    await migrate(target);
    await insertOrder(target, { id: 1, orderNumber: 'PO-THERE-1' });

    await expect(copySqliteToPostgres(source, target)).rejects.toThrow(/already has production orders/);
    expect((await tableRows(target, 'production_orders')).map((row) => row.order_number)).toEqual(['PO-THERE-1']);
  });
});
