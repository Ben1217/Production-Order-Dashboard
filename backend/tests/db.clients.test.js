import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { toPostgresPlaceholders } from '../src/db/postgresClient.js';
import { TEST_DIALECT, createEmptyTestDatabase } from './helpers/testDatabase.js';

describe(`SQL client (${TEST_DIALECT})`, () => {
  let db;

  beforeEach(async () => {
    db = await createEmptyTestDatabase();
    await db.exec('CREATE TABLE items (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE)');
  });

  afterEach(async () => {
    await db.close();
  });

  async function itemNames() {
    const rows = await db.all('SELECT name FROM items ORDER BY id');
    return rows.map((row) => row.name);
  }

  it('names its dialect', () => {
    expect(db.dialect).toBe(TEST_DIALECT);
  });

  it('runs parameterised statements and returns rows as plain objects', async () => {
    await db.run('INSERT INTO items (id, name) VALUES (?, ?)', [1, 'bolt']);

    const row = await db.get('SELECT id, name FROM items WHERE name = ?', ['bolt']);

    expect(row).toEqual({ id: 1, name: 'bolt' });
    expect(Object.getPrototypeOf(row)).toBe(Object.prototype);
    expect(await db.all('SELECT id, name FROM items')).toEqual([{ id: 1, name: 'bolt' }]);
  });

  it('returns null from get when no row matches', async () => {
    expect(await db.get('SELECT id FROM items WHERE id = ?', [404])).toBeNull();
  });

  it('reports how many rows a statement changed', async () => {
    await db.run('INSERT INTO items (id, name) VALUES (?, ?), (?, ?)', [1, 'bolt', 2, 'nut']);

    expect(await db.run('UPDATE items SET name = name WHERE id > ?', [0])).toEqual({ changes: 2 });
    expect(await db.run('DELETE FROM items WHERE id = ?', [404])).toEqual({ changes: 0 });
  });

  it('commits a transaction and returns its result when the callback resolves', async () => {
    const result = await db.transaction(async (tx) => {
      await tx.run('INSERT INTO items (id, name) VALUES (?, ?)', [1, 'bolt']);
      await tx.run('INSERT INTO items (id, name) VALUES (?, ?)', [2, 'nut']);
      return tx.get('SELECT COUNT(*) AS count FROM items');
    });

    expect(Number(result.count)).toBe(2);
    expect(await itemNames()).toEqual(['bolt', 'nut']);
  });

  it('rolls back every statement of a transaction when its callback throws', async () => {
    const attempt = db.transaction(async (tx) => {
      await tx.run('INSERT INTO items (id, name) VALUES (?, ?)', [1, 'bolt']);
      throw new Error('stop');
    });

    await expect(attempt).rejects.toThrow('stop');
    expect(await itemNames()).toEqual([]);
  });

  it('rolls back when a statement inside the transaction fails', async () => {
    await db.run('INSERT INTO items (id, name) VALUES (?, ?)', [1, 'bolt']);

    const attempt = db.transaction(async (tx) => {
      await tx.run('INSERT INTO items (id, name) VALUES (?, ?)', [2, 'nut']);
      await tx.run('INSERT INTO items (id, name) VALUES (?, ?)', [3, 'bolt']);
    });

    await expect(attempt).rejects.toThrow();
    expect(await itemNames()).toEqual(['bolt']);
  });

  it('keeps a statement sent while a transaction is open out of that transaction', async () => {
    let markTransactionOpen;
    const transactionIsOpen = new Promise((resolve) => {
      markTransactionOpen = resolve;
    });
    let finishTransaction;
    const transactionMayFinish = new Promise((resolve) => {
      finishTransaction = resolve;
    });
    const failing = db.transaction(async (tx) => {
      await tx.run('INSERT INTO items (id, name) VALUES (?, ?)', [1, 'inside']);
      markTransactionOpen();
      await transactionMayFinish;
      throw new Error('abort');
    });

    // Sent by another request after the transaction above has begun writing.
    await transactionIsOpen;
    const outside = db.run('INSERT INTO items (id, name) VALUES (?, ?)', [2, 'outside']);
    finishTransaction();

    await expect(failing).rejects.toThrow('abort');
    await outside;
    expect(await itemNames()).toEqual(['outside']);
  });

  it('runs a transaction requested inside a transaction as part of the outer one', async () => {
    await db.transaction(async (tx) => {
      await tx.transaction(async (inner) => {
        await inner.run('INSERT INTO items (id, name) VALUES (?, ?)', [1, 'bolt']);
      });
    });

    expect(await itemNames()).toEqual(['bolt']);
  });

  it('runs several statements at once with exec', async () => {
    await db.exec("INSERT INTO items (id, name) VALUES (1, 'bolt'); INSERT INTO items (id, name) VALUES (2, 'nut');");

    expect(await itemNames()).toEqual(['bolt', 'nut']);
  });
});

describe('toPostgresPlaceholders', () => {
  it('numbers each ? placeholder in order', () => {
    expect(toPostgresPlaceholders('SELECT * FROM t WHERE a = ? AND b IN (?, ?)')).toBe(
      'SELECT * FROM t WHERE a = $1 AND b IN ($2, $3)',
    );
  });

  it('leaves question marks inside quoted text alone', () => {
    expect(toPostgresPlaceholders("SELECT '?', 'it''s ?' FROM t WHERE a = ?")).toBe(
      "SELECT '?', 'it''s ?' FROM t WHERE a = $1",
    );
  });

  it('returns SQL without placeholders unchanged', () => {
    expect(toPostgresPlaceholders("SELECT 1 WHERE a LIKE 'x' ESCAPE '\\'")).toBe(
      "SELECT 1 WHERE a LIKE 'x' ESCAPE '\\'",
    );
  });
});
