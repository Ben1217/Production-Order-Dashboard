import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createDatabase } from '../src/config/database.js';
import { createApp } from '../src/app.js';

const FIXED_NOW = new Date('2026-12-02T10:00:00.000Z');

async function createOrderViaApi(app, overrides = {}) {
  const res = await request(app)
    .post('/api/orders')
    .send({
      product_name: 'Test Part',
      sku: 'SKU-TEST-1',
      quantity: 10,
      workstation: 'Line A - 5-Axis CNC',
      priority_tier: 'normal',
      due_date: '2026-12-10',
      ...overrides,
    });
  expect(res.status).toBe(201);
  return res.body.order;
}

async function transitionViaApi(app, id, statuses) {
  for (const status of statuses) {
    const res = await request(app).patch(`/api/orders/${id}/status`).send({ status });
    expect(res.status).toBe(200);
  }
}

function sortedOrderNumbers(res) {
  return res.body.orders.map((order) => order.order_number).sort();
}

describe('Production Orders HTTP API', () => {
  let db;
  let app;

  beforeEach(() => {
    db = createDatabase(':memory:');
    app = createApp({ db, nowFn: () => FIXED_NOW });
  });

  afterEach(() => {
    db.close();
  });

  it('responds to GET /api/health', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      status: 'ok',
      timestamp: FIXED_NOW.toISOString(),
    });
  });

  it('creates, lists, filters, updates, transitions, and deletes production orders', async () => {
    // 1. Create order
    const createRes = await request(app).post('/api/orders').send({
      order_number: 'po-2026-777',
      product_name: 'Precision Gear Hub',
      sku: 'sku-gear-77',
      quantity: 80,
      workstation: 'Line A - 5-Axis CNC',
      priority_tier: 'high',
      due_date: '2026-12-03',
      notes: 'First-article inspection required',
    });

    expect(createRes.status).toBe(201);
    expect(createRes.body.order).toMatchObject({
      order_number: 'PO-2026-777',
      sku: 'SKU-GEAR-77',
      status: 'pending',
      priority_tier: 'high',
      days_until_due: 1,
      is_overdue: false,
    });
    const createdId = createRes.body.order.id;

    // 2. Create second order for filtering tests
    await request(app).post('/api/orders').send({
      product_name: 'Enclosure Bracket',
      sku: 'SKU-ENC-10',
      quantity: 20,
      workstation: 'Assembly Bay 1',
      priority_tier: 'low',
      due_date: '2026-12-10',
    });

    // 3. List & search
    const listRes = await request(app).get('/api/orders?search=gear');
    expect(listRes.status).toBe(200);
    expect(listRes.body.orders).toHaveLength(1);
    expect(listRes.body.orders[0].order_number).toBe('PO-2026-777');
    expect(listRes.body.summary.total).toBe(2);
    expect(listRes.body.summary.filteredTotal).toBe(1);

    // 4. Patch editable fields
    const patchRes = await request(app).patch(`/api/orders/${createdId}`).send({
      quantity: 120,
      priority_tier: 'urgent',
    });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.order.quantity).toBe(120);
    expect(patchRes.body.order.priority_tier).toBe('urgent');

    // 5. Reject invalid status transition (pending -> completed)
    const invalidTransition = await request(app)
      .patch(`/api/orders/${createdId}/status`)
      .send({ status: 'completed' });
    expect(invalidTransition.status).toBe(409);
    expect(invalidTransition.body.error.code).toBe('INVALID_STATUS_TRANSITION');

    // 6. Execute valid lifecycle pending -> in_progress -> completed
    const startRes = await request(app)
      .patch(`/api/orders/${createdId}/status`)
      .send({ status: 'in_progress' });
    expect(startRes.status).toBe(200);
    expect(startRes.body.order.status).toBe('in_progress');
    expect(startRes.body.order.started_at).toBe(FIXED_NOW.toISOString());

    const completeRes = await request(app)
      .patch(`/api/orders/${createdId}/status`)
      .send({ status: 'completed' });
    expect(completeRes.status).toBe(200);
    expect(completeRes.body.order.status).toBe('completed');
    expect(completeRes.body.order.priority_score).toBe(0);

    // 7. Delete order
    const deleteRes = await request(app).delete(`/api/orders/${createdId}`);
    expect(deleteRes.status).toBe(204);

    const getDeleted = await request(app).get(`/api/orders/${createdId}`);
    expect(getDeleted.status).toBe(404);
  });

  it('returns 400 validation errors for malformed payloads and invalid calendar dates', async () => {
    const res = await request(app).post('/api/orders').send({
      product_name: 'X',
      sku: 'S',
      quantity: -5,
      workstation: 'Line A',
      due_date: '2026-02-30',
    });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(Array.isArray(res.body.error.details)).toBe(true);
  });

  it('returns 409 conflict on duplicate order numbers and 404 on unknown routes', async () => {
    const payload = {
      order_number: 'PO-DUP-1',
      product_name: 'Valve Housing',
      sku: 'SKU-VLV-1',
      quantity: 10,
      workstation: 'Line C - Stamping',
      priority_tier: 'normal',
      due_date: '2026-12-06',
    };

    const first = await request(app).post('/api/orders').send(payload);
    expect(first.status).toBe(201);

    const duplicate = await request(app).post('/api/orders').send(payload);
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe('DUPLICATE_ORDER_NUMBER');

    const unknown = await request(app).get('/api/does-not-exist');
    expect(unknown.status).toBe(404);
    expect(unknown.body.error.code).toBe('ROUTE_NOT_FOUND');
  });

  describe('GET /api/orders status filter', () => {
    beforeEach(async () => {
      await createOrderViaApi(app, { order_number: 'PO-PEND-1', priority_tier: 'high' });
      const active = await createOrderViaApi(app, { order_number: 'PO-PROG-1', priority_tier: 'high' });
      const held = await createOrderViaApi(app, { order_number: 'PO-HOLD-1' });
      const done = await createOrderViaApi(app, { order_number: 'PO-DONE-1' });
      await transitionViaApi(app, active.id, ['in_progress']);
      await transitionViaApi(app, held.id, ['on_hold']);
      await transitionViaApi(app, done.id, ['in_progress', 'completed']);
    });

    it('filters by a single status without changing board-wide summary counts', async () => {
      const res = await request(app).get('/api/orders?status=pending');

      expect(res.status).toBe(200);
      expect(sortedOrderNumbers(res)).toEqual(['PO-PEND-1']);
      expect(res.body.summary).toMatchObject({
        total: 4,
        filteredTotal: 1,
        byStatus: { pending: 1, in_progress: 1, on_hold: 1, completed: 1, cancelled: 0 },
      });
    });

    it('filters by a comma-separated list of statuses', async () => {
      const res = await request(app).get('/api/orders?status=pending,on_hold');

      expect(res.status).toBe(200);
      expect(sortedOrderNumbers(res)).toEqual(['PO-HOLD-1', 'PO-PEND-1']);
      expect(res.body.summary.filteredTotal).toBe(2);
      expect(res.body.summary.total).toBe(4);
    });

    it('accepts repeated status params and ignores duplicates', async () => {
      const res = await request(app).get(
        '/api/orders?status=in_progress&status=completed&status=in_progress',
      );

      expect(res.status).toBe(200);
      expect(sortedOrderNumbers(res)).toEqual(['PO-DONE-1', 'PO-PROG-1']);
    });

    it('returns every order for status=all, an empty status, or no status param', async () => {
      for (const path of ['/api/orders?status=all', '/api/orders?status=', '/api/orders']) {
        const res = await request(app).get(path);
        expect(res.status).toBe(200);
        expect(res.body.orders).toHaveLength(4);
      }
    });

    it('treats "all" anywhere in the list as no status filter', async () => {
      const res = await request(app).get('/api/orders?status=pending,all');

      expect(res.status).toBe(200);
      expect(res.body.orders).toHaveLength(4);
    });

    it('trims whitespace around comma-separated statuses', async () => {
      const res = await request(app).get('/api/orders?status=pending,%20on_hold');

      expect(res.status).toBe(200);
      expect(sortedOrderNumbers(res)).toEqual(['PO-HOLD-1', 'PO-PEND-1']);
    });

    it('combines the status filter with priority tier and search filters', async () => {
      const res = await request(app).get(
        '/api/orders?status=pending,in_progress&priority_tier=high&search=PROG',
      );

      expect(res.status).toBe(200);
      expect(sortedOrderNumbers(res)).toEqual(['PO-PROG-1']);
    });

    it('rejects unknown statuses with a 400 validation error that names the status filter', async () => {
      const invalidPaths = [
        '/api/orders?status=bogus',
        '/api/orders?status=pending,bogus',
        '/api/orders?status[key]=pending',
      ];
      for (const path of invalidPaths) {
        const res = await request(app).get(path);
        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
        expect(res.body.error.message).toMatch(/status/i);
      }
    });
  });
});
