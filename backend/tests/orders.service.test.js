import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDatabase } from '../src/config/database.js';
import { createOrdersRepository } from '../src/repositories/orders.repository.js';
import { createOrdersService } from '../src/services/orders.service.js';
import { calculatePriorityDetails } from '../src/domain/priorityScore.js';
import { InvalidTransitionError } from '../src/domain/statusTransitions.js';
import { ConflictError, NotFoundError } from '../src/middleware/errorHandler.js';

const FIXED_NOW = new Date('2026-12-02T10:00:00.000Z');

function buildOrderPayload(overrides = {}) {
  return {
    product_name: 'Test Part',
    sku: 'SKU-TEST-1',
    quantity: 10,
    workstation: 'Line A - 5-Axis CNC',
    priority_tier: 'normal',
    due_date: '2026-12-10',
    ...overrides,
  };
}

function sortedIds(orders) {
  return orders.map((order) => order.id).sort((a, b) => a - b);
}

describe('Orders Service & Domain Rules', () => {
  let db;
  let repository;
  let service;

  beforeEach(() => {
    db = createDatabase(':memory:');
    repository = createOrdersRepository(db);
    service = createOrdersService({
      ordersRepository: repository,
      nowFn: () => FIXED_NOW,
    });
  });

  afterEach(() => {
    db.close();
  });

  it('auto-generates unique order numbers and rejects duplicate explicit numbers', () => {
    const first = service.createOrder({
      product_name: 'CNC Bracket',
      sku: 'SKU-100',
      quantity: 25,
      workstation: 'Line A - 5-Axis CNC',
      priority_tier: 'normal',
      due_date: '2026-12-05',
      notes: '',
    });

    expect(first.order_number).toMatch(/^PO-2026-\d+$/);
    expect(first.status).toBe('pending');
    expect(first.allowed_transitions).toEqual(['in_progress', 'on_hold', 'cancelled']);

    const explicit = service.createOrder({
      order_number: 'PO-CUSTOM-900',
      product_name: 'Servo Shaft',
      sku: 'SKU-200',
      quantity: 40,
      workstation: 'Line B - Swiss Lathe',
      priority_tier: 'high',
      due_date: '2026-12-03',
      notes: '',
    });

    expect(explicit.order_number).toBe('PO-CUSTOM-900');

    expect(() =>
      service.createOrder({
        order_number: 'PO-CUSTOM-900',
        product_name: 'Duplicate',
        sku: 'SKU-201',
        quantity: 10,
        workstation: 'Line B - Swiss Lathe',
        priority_tier: 'low',
        due_date: '2026-12-10',
        notes: '',
      }),
    ).toThrow(ConflictError);
  });

  it('computes deterministic priority scores and ranks urgent overdue orders first', () => {
    const lowFuture = service.createOrder({
      order_number: 'PO-LOW-1',
      product_name: 'Enclosure Lid',
      sku: 'SKU-LOW',
      quantity: 20,
      workstation: 'Finishing Cell 3',
      priority_tier: 'low',
      due_date: '2026-12-20',
    });

    const urgentOverdue = service.createOrder({
      order_number: 'PO-URG-1',
      product_name: 'Motor Housing',
      sku: 'SKU-URG',
      quantity: 150,
      workstation: 'Line A - 5-Axis CNC',
      priority_tier: 'urgent',
      due_date: '2026-12-01',
    });

    const { orders, summary } = service.listOrders({ status: 'all', priority_tier: 'all' });

    expect(orders[0].order_number).toBe('PO-URG-1');
    expect(orders[0].is_overdue).toBe(true);
    expect(orders[0].days_until_due).toBe(-1);
    expect(orders[0].priority_score).toBeGreaterThan(orders[1].priority_score);
    expect(lowFuture.is_overdue).toBe(false);
    expect(summary.overdueCount).toBe(1);
    expect(summary.total).toBe(2);
  });

  it('applies execution state modifiers and zeroes score for terminal orders', () => {
    const baseOrder = {
      priority_tier: 'high',
      due_date: '2026-12-04',
      quantity: 100,
    };

    const pendingScore = calculatePriorityDetails({ ...baseOrder, status: 'pending' }, FIXED_NOW);
    const activeScore = calculatePriorityDetails({ ...baseOrder, status: 'in_progress' }, FIXED_NOW);
    const holdScore = calculatePriorityDetails({ ...baseOrder, status: 'on_hold' }, FIXED_NOW);
    const completedScore = calculatePriorityDetails(
      { ...baseOrder, status: 'completed' },
      FIXED_NOW,
    );

    expect(activeScore.priority_score).toBeGreaterThan(pendingScore.priority_score);
    expect(holdScore.priority_score).toBeLessThan(pendingScore.priority_score);
    expect(completedScore).toEqual({
      priority_score: 0,
      priority_band: 'none',
      days_until_due: 2,
      is_overdue: false,
    });
  });

  it('enforces valid status transitions and tracks started_at / completed_at timestamps', () => {
    const order = service.createOrder({
      product_name: 'Manifold Block',
      sku: 'SKU-MAN-10',
      quantity: 15,
      workstation: 'Line A - 5-Axis CNC',
      priority_tier: 'high',
      due_date: '2026-12-04',
    });

    // Cannot skip straight from pending to completed
    expect(() => service.transitionOrderStatus(order.id, 'completed')).toThrow(
      InvalidTransitionError,
    );

    const started = service.transitionOrderStatus(order.id, 'in_progress');
    expect(started.status).toBe('in_progress');
    expect(started.started_at).toBe(FIXED_NOW.toISOString());
    expect(started.completed_at).toBeNull();

    const paused = service.transitionOrderStatus(order.id, 'on_hold');
    expect(paused.status).toBe('on_hold');
    expect(paused.started_at).toBe(FIXED_NOW.toISOString());

    const resumed = service.transitionOrderStatus(order.id, 'in_progress');
    expect(resumed.status).toBe('in_progress');
    expect(resumed.started_at).toBe(FIXED_NOW.toISOString());

    const completed = service.transitionOrderStatus(order.id, 'completed');
    expect(completed.status).toBe('completed');
    expect(completed.completed_at).toBe(FIXED_NOW.toISOString());
    expect(completed.priority_score).toBe(0);
    expect(completed.allowed_transitions).toEqual([]);

    // Terminal orders cannot transition further or be edited
    expect(() => service.transitionOrderStatus(order.id, 'in_progress')).toThrow(
      InvalidTransitionError,
    );
    expect(() => service.updateOrder(order.id, { quantity: 99 })).toThrow(ConflictError);
  });

  it('skips auto-generated order numbers that are already taken', () => {
    // The first row gets id 1, so the next generated candidate is PO-2026-1002 - already used here.
    service.createOrder(buildOrderPayload({ order_number: 'PO-2026-1002' }));

    const generated = service.createOrder(buildOrderPayload());

    expect(generated.order_number).toBe('PO-2026-1003');
  });

  it('stores explicit order numbers in uppercase', () => {
    const created = service.createOrder(buildOrderPayload({ order_number: 'po-mixed-7' }));

    expect(created.order_number).toBe('PO-MIXED-7');
  });

  it('throws NotFoundError when accessing or deleting non-existent orders', () => {
    expect(() => service.getOrderById(999)).toThrow(NotFoundError);
    expect(() => service.deleteOrder(999)).toThrow(NotFoundError);
  });

  it('filters listOrders by a single status string or a list of statuses', () => {
    const pending = service.createOrder(buildOrderPayload({ order_number: 'PO-PEND-1' }));
    const held = service.createOrder(buildOrderPayload({ order_number: 'PO-HOLD-1' }));
    const active = service.createOrder(buildOrderPayload({ order_number: 'PO-PROG-1' }));
    service.transitionOrderStatus(held.id, 'on_hold');
    service.transitionOrderStatus(active.id, 'in_progress');

    const single = service.listOrders({ status: 'on_hold' });
    expect(sortedIds(single.orders)).toEqual([held.id]);

    const multiple = service.listOrders({ status: ['pending', 'on_hold'] });
    expect(sortedIds(multiple.orders)).toEqual(sortedIds([pending, held]));
    expect(multiple.summary.filteredTotal).toBe(2);
    expect(multiple.summary.total).toBe(3);

    const unfiltered = service.listOrders({ status: [] });
    expect(unfiltered.orders).toHaveLength(3);
  });

  it('reuses the matching rows for the summary only when no filter is applied', () => {
    service.createOrder(buildOrderPayload());
    const findAllSpy = vi.spyOn(repository, 'findAll');

    service.listOrders({ status: [], priority_tier: 'all' });
    expect(findAllSpy).toHaveBeenCalledTimes(1);

    findAllSpy.mockClear();
    service.listOrders({ status: ['pending'], priority_tier: 'all' });
    expect(findAllSpy).toHaveBeenCalledTimes(2);
  });
});
