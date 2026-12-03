import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createDatabase } from '../src/config/database.js';
import {
  MAX_BULK_ORDERS,
  buildBulkOrders,
  buildSeedOrders,
  parseSeedArgs,
  seedOrders,
} from '../src/db/seed.js';
import { ORDER_STATUSES } from '../src/domain/statusTransitions.js';
import { PRIORITY_TIERS } from '../src/domain/priorityScore.js';

const REFERENCE = new Date('2026-12-02T10:00:00.000Z');

function countOrders(db) {
  return Number(db.prepare('SELECT COUNT(*) AS count FROM production_orders').get().count);
}

describe('seed', () => {
  let db;

  beforeEach(() => {
    db = createDatabase(':memory:');
  });

  afterEach(() => {
    db.close();
  });

  describe('seedOrders', () => {
    it('inserts the sample orders into an empty database', () => {
      const result = seedOrders(db, { referenceDate: REFERENCE });

      expect(result).toEqual({ inserted: buildSeedOrders(REFERENCE).length, skipped: false });
      expect(countOrders(db)).toBe(result.inserted);
    });

    it('skips seeding when orders already exist', () => {
      seedOrders(db, { referenceDate: REFERENCE });

      expect(seedOrders(db, { referenceDate: REFERENCE })).toEqual({ inserted: 0, skipped: true });
      expect(countOrders(db)).toBe(buildSeedOrders(REFERENCE).length);
    });

    it('replaces existing orders when reset is requested', () => {
      seedOrders(db, { referenceDate: REFERENCE });

      const result = seedOrders(db, { reset: true, count: 40, referenceDate: REFERENCE });

      expect(result).toEqual({ inserted: 40, skipped: false });
      expect(countOrders(db)).toBe(40);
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
