import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  MAX_BULK_ORDERS,
  buildBulkOrders,
  buildSeedOrders,
  parseSeedArgs,
  seedOrders,
} from '../src/db/seed.js';
import { ORDER_STATUSES } from '../src/domain/statusTransitions.js';
import { PRIORITY_TIERS } from '../src/domain/priorityScore.js';
import { TEST_DIALECT, createTestDatabase } from './helpers/testDatabase.js';

const REFERENCE = new Date('2026-12-02T10:00:00.000Z');

async function countOrders(db) {
  return Number((await db.get('SELECT COUNT(*) AS count FROM production_orders')).count);
}

describe(`seed (${TEST_DIALECT})`, () => {
  let db;

  beforeEach(async () => {
    db = await createTestDatabase();
  });

  afterEach(async () => {
    await db.close();
  });

  describe('seedOrders', () => {
    it('inserts the sample orders into an empty database', async () => {
      const result = await seedOrders(db, { referenceDate: REFERENCE });

      expect(result).toEqual({ inserted: buildSeedOrders(REFERENCE).length, skipped: false });
      expect(await countOrders(db)).toBe(result.inserted);
    });

    it('skips seeding when orders already exist', async () => {
      await seedOrders(db, { referenceDate: REFERENCE });

      expect(await seedOrders(db, { referenceDate: REFERENCE })).toEqual({ inserted: 0, skipped: true });
      expect(await countOrders(db)).toBe(buildSeedOrders(REFERENCE).length);
    });

    it('replaces existing orders when reset is requested', async () => {
      await seedOrders(db, { referenceDate: REFERENCE });

      const result = await seedOrders(db, { reset: true, count: 40, referenceDate: REFERENCE });

      expect(result).toEqual({ inserted: 40, skipped: false });
      expect(await countOrders(db)).toBe(40);
    });

    it('gives every sample order a "created" history entry and believable progress', async () => {
      await seedOrders(db, { referenceDate: REFERENCE });

      const orders = await db.all('SELECT id, status, quantity, completed_quantity FROM production_orders ORDER BY id');
      const history = await db.all("SELECT order_id, actor FROM order_activity WHERE event_type = 'created' ORDER BY order_id");
      expect(history).toEqual(orders.map(({ id }) => ({ order_id: id, actor: 'system' })));
      for (const order of orders) {
        if (order.status === 'completed') expect(order.completed_quantity).toBe(order.quantity);
        if (order.status === 'pending') expect(order.completed_quantity).toBe(0);
        if (order.status === 'in_progress') {
          expect(order.completed_quantity).toBeGreaterThan(0);
          expect(order.completed_quantity).toBeLessThan(order.quantity);
        }
      }
    });

    it('inserts more orders than fit in one batch', async () => {
      const result = await seedOrders(db, { count: 1234, referenceDate: REFERENCE });

      expect(result).toEqual({ inserted: 1234, skipped: false });
      expect(await countOrders(db)).toBe(1234);
    });
  });

  describe('buildBulkOrders', () => {
    it('builds the requested number of valid orders with unique order numbers', () => {
      const orders = buildBulkOrders(500, REFERENCE);

      expect(orders).toHaveLength(500);
      expect(new Set(orders.map((order) => order.order_number)).size).toBe(500);
      for (const order of orders) {
        expect(order.order_number).toMatch(/^[A-Z0-9][A-Z0-9-]{2,31}$/);
        expect(ORDER_STATUSES).toContain(order.status);
        expect(PRIORITY_TIERS).toContain(order.priority_tier);
        expect(order.quantity).toBeGreaterThan(0);
        expect(order.due_date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      }
    });

    it('covers every status and keeps lifecycle timestamps consistent', () => {
      const orders = buildBulkOrders(200, REFERENCE);

      expect(new Set(orders.map((order) => order.status))).toEqual(new Set(ORDER_STATUSES));
      for (const order of orders) {
        const hasStarted = ['in_progress', 'on_hold', 'completed'].includes(order.status);
        expect(order.started_at !== null).toBe(hasStarted);
        expect(order.completed_at !== null).toBe(order.status === 'completed');
        if (order.completed_at) {
          expect(order.completed_at > order.started_at).toBe(true);
        }
      }
    });

    it('is deterministic for the same reference date', () => {
      expect(buildBulkOrders(50, REFERENCE)).toEqual(buildBulkOrders(50, REFERENCE));
    });
  });

  describe('parseSeedArgs', () => {
    it('defaults to the sample data without reset', () => {
      expect(parseSeedArgs([])).toEqual({ reset: false, count: undefined });
    });

    it('reads --reset and --bulk', () => {
      expect(parseSeedArgs(['--reset', '--bulk=5000'])).toEqual({ reset: true, count: 5000 });
      expect(parseSeedArgs(['--bulk', '12'])).toEqual({ reset: false, count: 12 });
    });

    it.each(['0', '-5', '1.5', 'abc', String(MAX_BULK_ORDERS + 1)])(
      'rejects --bulk=%s',
      (value) => {
        expect(() => parseSeedArgs([`--bulk=${value}`])).toThrow(/--bulk/);
      },
    );

    it('rejects unknown options', () => {
      expect(() => parseSeedArgs(['--force'])).toThrow();
    });
  });
});
