import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openDatabase, resolveDbPath } from '../src/config/database.js';
import { MIGRATIONS } from '../src/db/migrations.js';

const NOW = '2026-12-05T08:00:00.000Z';

describe('openDatabase', () => {
  let directory;

  beforeEach(() => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'orders-db-'));
  });

  afterEach(() => {
    fs.rmSync(directory, { recursive: true, force: true });
  });

  it('keeps orders in the SQLite file across a restart', async () => {
    const dbPath = path.join(directory, 'nested', 'orders.db');
    const beforeRestart = await openDatabase({ dbPath });
    await beforeRestart.run(
      `INSERT INTO production_orders (order_number, product_name, sku, quantity, workstation, due_date, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      ['PO-KEEP-1', 'Bracket', 'SKU-1', 5, 'Line A', '2026-12-10', NOW, NOW],
    );
    await beforeRestart.close();

    const afterRestart = await openDatabase({ dbPath });

    expect(await afterRestart.all('SELECT order_number FROM production_orders')).toEqual([{ order_number: 'PO-KEEP-1' }]);
    expect(await afterRestart.all('SELECT version FROM schema_migrations')).toHaveLength(MIGRATIONS.length);
    await afterRestart.close();
  });

  it('stops with an error when PostgreSQL cannot be reached', async () => {
    await expect(openDatabase({ databaseUrl: 'postgresql://orders:secret@127.0.0.1:1/orders' })).rejects.toThrow();
  }, 15_000);
});

describe('resolveDbPath', () => {
  it('resolves a relative path from the backend folder and keeps :memory:', () => {
    expect(resolveDbPath('./data/orders.db')).toBe(path.resolve(import.meta.dirname, '..', 'data', 'orders.db'));
    expect(resolveDbPath(':memory:')).toBe(':memory:');
  });
});
