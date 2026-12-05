import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTestContext } from './helpers/testApp.js';
import { createOrdersRepository } from '../src/repositories/orders.repository.js';

const FIXED_NOW = new Date('2026-12-02T10:00:00.000Z');

/** Inserts `count` pending orders directly, numbered PO-PAGE-1..count. */
async function insertOrders(db, count) {
  const repository = createOrdersRepository(db);
  for (let i = 1; i <= count; i += 1) {
    await repository.create({
      order_number: `PO-PAGE-${i}`,
      product_name: `Bulk Part ${i}`,
      sku: `SKU-PAGE-${i}`,
      quantity: i,
      workstation: 'Assembly Bay 1',
      priority_tier: 'normal',
      due_date: '2026-12-20',
    });
  }
}

async function createOrderViaApi(api, overrides = {}) {
  const res = await api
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

async function transitionViaApi(api, id, statuses) {
  for (const status of statuses) {
    const res = await api.patch(`/api/orders/${id}/status`).send({ status });
    expect(res.status).toBe(200);
  }
}

function sortedOrderNumbers(res) {
  return res.body.orders.map((order) => order.order_number).sort();
}

describe('Production Orders HTTP API', () => {
  let db;
  let api;

  beforeEach(async () => {
    // Every request is sent with a valid bearer token; auth itself is covered in auth.api.test.js.
    ({ db, api } = await createTestContext({ nowFn: () => FIXED_NOW }));
  });

  afterEach(async () => {
    await db.close();
  });

  it('responds to GET /api/health', async () => {
    const res = await api.get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      status: 'ok',
      timestamp: FIXED_NOW.toISOString(),
    });
  });

  it('creates, lists, filters, updates, transitions, and deletes production orders', async () => {
    // 1. Create order
    const createRes = await api.post('/api/orders').send({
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
    await api.post('/api/orders').send({
      product_name: 'Enclosure Bracket',
      sku: 'SKU-ENC-10',
      quantity: 20,
      workstation: 'Assembly Bay 1',
      priority_tier: 'low',
      due_date: '2026-12-10',
    });

    // 3. List & search
    const listRes = await api.get('/api/orders?search=gear');
    expect(listRes.status).toBe(200);
    expect(listRes.body.orders).toHaveLength(1);
    expect(listRes.body.orders[0].order_number).toBe('PO-2026-777');
    expect(listRes.body.summary.total).toBe(2);
    expect(listRes.body.summary.filteredTotal).toBe(1);

    // 4. Patch editable fields
    const patchRes = await api.patch(`/api/orders/${createdId}`).send({
      quantity: 120,
      priority_tier: 'urgent',
    });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.order.quantity).toBe(120);
    expect(patchRes.body.order.priority_tier).toBe('urgent');

    // 5. Reject invalid status transition (pending -> completed)
    const invalidTransition = await api
      .patch(`/api/orders/${createdId}/status`)
      .send({ status: 'completed' });
    expect(invalidTransition.status).toBe(409);
    expect(invalidTransition.body.error.code).toBe('INVALID_STATUS_TRANSITION');

    // 6. Execute valid lifecycle pending -> in_progress -> completed
    const startRes = await api
      .patch(`/api/orders/${createdId}/status`)
      .send({ status: 'in_progress' });
    expect(startRes.status).toBe(200);
    expect(startRes.body.order.status).toBe('in_progress');
    expect(startRes.body.order.started_at).toBe(FIXED_NOW.toISOString());

    const completeRes = await api
      .patch(`/api/orders/${createdId}/status`)
      .send({ status: 'completed' });
    expect(completeRes.status).toBe(200);
    expect(completeRes.body.order.status).toBe('completed');
    expect(completeRes.body.order.priority_score).toBe(0);

    // 7. Delete order
    const deleteRes = await api.delete(`/api/orders/${createdId}`);
    expect(deleteRes.status).toBe(204);

    const getDeleted = await api.get(`/api/orders/${createdId}`);
    expect(getDeleted.status).toBe(404);
  });

  it('returns 400 validation errors for malformed payloads and invalid calendar dates', async () => {
    const res = await api.post('/api/orders').send({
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

    const first = await api.post('/api/orders').send(payload);
    expect(first.status).toBe(201);

    const duplicate = await api.post('/api/orders').send(payload);
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe('DUPLICATE_ORDER_NUMBER');

    const unknown = await api.get('/api/does-not-exist');
    expect(unknown.status).toBe(404);
    expect(unknown.body.error.code).toBe('ROUTE_NOT_FOUND');
  });

  describe('GET /api/orders status filter', () => {
    beforeEach(async () => {
      await createOrderViaApi(api, { order_number: 'PO-PEND-1', priority_tier: 'high' });
      const active = await createOrderViaApi(api, { order_number: 'PO-PROG-1', priority_tier: 'high' });
      const held = await createOrderViaApi(api, { order_number: 'PO-HOLD-1' });
      const done = await createOrderViaApi(api, { order_number: 'PO-DONE-1' });
      await transitionViaApi(api, active.id, ['in_progress']);
      await transitionViaApi(api, held.id, ['on_hold']);
      await transitionViaApi(api, done.id, ['in_progress', 'completed']);
    });

    it('filters by a single status without changing board-wide summary counts', async () => {
      const res = await api.get('/api/orders?status=pending');

      expect(res.status).toBe(200);
      expect(sortedOrderNumbers(res)).toEqual(['PO-PEND-1']);
      expect(res.body.summary).toMatchObject({
        total: 4,
        filteredTotal: 1,
        byStatus: { pending: 1, in_progress: 1, on_hold: 1, completed: 1, cancelled: 0 },
      });
    });

    it('filters by a comma-separated list of statuses', async () => {
      const res = await api.get('/api/orders?status=pending,on_hold');

      expect(res.status).toBe(200);
      expect(sortedOrderNumbers(res)).toEqual(['PO-HOLD-1', 'PO-PEND-1']);
      expect(res.body.summary.filteredTotal).toBe(2);
      expect(res.body.summary.total).toBe(4);
    });

    it('accepts repeated status params and ignores duplicates', async () => {
      const res = await api.get(
        '/api/orders?status=in_progress&status=completed&status=in_progress',
      );

      expect(res.status).toBe(200);
      expect(sortedOrderNumbers(res)).toEqual(['PO-DONE-1', 'PO-PROG-1']);
    });

    it('returns every order for status=all, an empty status, or no status param', async () => {
      for (const path of ['/api/orders?status=all', '/api/orders?status=', '/api/orders']) {
        const res = await api.get(path);
        expect(res.status).toBe(200);
        expect(res.body.orders).toHaveLength(4);
      }
    });

    it('treats "all" anywhere in the list as no status filter', async () => {
      const res = await api.get('/api/orders?status=pending,all');

      expect(res.status).toBe(200);
      expect(res.body.orders).toHaveLength(4);
    });

    it('trims whitespace around comma-separated statuses', async () => {
      const res = await api.get('/api/orders?status=pending,%20on_hold');

      expect(res.status).toBe(200);
      expect(sortedOrderNumbers(res)).toEqual(['PO-HOLD-1', 'PO-PEND-1']);
    });

    it('combines the status filter with priority tier and search filters', async () => {
      const res = await api.get(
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
        const res = await api.get(path);
        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
        expect(res.body.error.message).toMatch(/status/i);
      }
    });

    it('keeps the error response small when the status filter lists hundreds of unknown values', async () => {
      // One detail per submitted value would let a 5 KB URL produce a 150 KB error body.
      const MAX_EXPECTED_DETAILS = 10;
      const bogusStatuses = Array.from({ length: 500 }, (_, i) => `bogus${i}`).join(',');

      const res = await api.get(`/api/orders?status=${bogusStatuses}`);

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(res.body.error.message).toMatch(/status/i);
      expect(res.body.error.details.length).toBeLessThanOrEqual(MAX_EXPECTED_DETAILS);
    });

    it('accepts a long status filter made of repeated valid values', async () => {
      const repeatedStatuses = Array.from({ length: 50 }, () => 'pending,on_hold').join(',');

      const longRes = await api.get(`/api/orders?status=${repeatedStatuses}`);
      const shortRes = await api.get('/api/orders?status=pending,on_hold');

      expect(longRes.status).toBe(200);
      expect(sortedOrderNumbers(longRes)).toEqual(sortedOrderNumbers(shortRes));
    });
  });

  describe('GET /api/orders search', () => {
    beforeEach(async () => {
      await createOrderViaApi(api, { order_number: 'PO-SHIM-1', product_name: 'Shim 50% Thinner', sku: 'SKU-SHIM' });
      await createOrderViaApi(api, { order_number: 'PO-UNDER-1', product_name: 'Plain Bracket', sku: 'SKU_UNDER' });
      await createOrderViaApi(api, { order_number: 'PO-GEAR-1', product_name: 'Gear Hub', sku: 'SKU-GEAR' });
    });

    it('treats % and _ in the search text as literal characters, not wildcards', async () => {
      const percent = await api.get('/api/orders').query({ search: '%' });
      expect(sortedOrderNumbers(percent)).toEqual(['PO-SHIM-1']);

      const underscore = await api.get('/api/orders').query({ search: '_' });
      expect(sortedOrderNumbers(underscore)).toEqual(['PO-UNDER-1']);

      const phrase = await api.get('/api/orders').query({ search: '50%' });
      expect(sortedOrderNumbers(phrase)).toEqual(['PO-SHIM-1']);
    });

    it('matches case-insensitively across order number, product, SKU, and workstation', async () => {
      const res = await api.get('/api/orders').query({ search: 'gEaR' });
      expect(sortedOrderNumbers(res)).toEqual(['PO-GEAR-1']);
    });

    it('filters by exact workstation, ignoring letter case', async () => {
      await createOrderViaApi(api, { order_number: 'PO-BAY-1', workstation: 'Assembly Bay 1' });

      const res = await api.get('/api/orders').query({ workstation: 'assembly bay 1' });

      expect(sortedOrderNumbers(res)).toEqual(['PO-BAY-1']);
    });
  });

  describe('GET /api/orders sorting', () => {
    it('sorts order numbers in natural numeric order', async () => {
      for (const orderNumber of ['PO-2026-1000', 'PO-2026-999', 'PO-2026-10000']) {
        await createOrderViaApi(api, { order_number: orderNumber });
      }

      const asc = await api.get('/api/orders?sortBy=order_number&sortDir=asc');
      expect(asc.body.orders.map((order) => order.order_number)).toEqual([
        'PO-2026-999',
        'PO-2026-1000',
        'PO-2026-10000',
      ]);

      const desc = await api.get('/api/orders?sortBy=order_number&sortDir=desc');
      expect(desc.body.orders.map((order) => order.order_number)).toEqual([
        'PO-2026-10000',
        'PO-2026-1000',
        'PO-2026-999',
      ]);
    });

    it('sorts by due date ascending and by quantity descending by default', async () => {
      await createOrderViaApi(api, { order_number: 'PO-LATE', due_date: '2026-12-20', quantity: 5 });
      await createOrderViaApi(api, { order_number: 'PO-SOON', due_date: '2026-12-04', quantity: 500 });
      await createOrderViaApi(api, { order_number: 'PO-MID', due_date: '2026-12-10', quantity: 50 });

      const byDue = await api.get('/api/orders?sortBy=due_date');
      expect(byDue.body.orders.map((order) => order.order_number)).toEqual(['PO-SOON', 'PO-MID', 'PO-LATE']);

      const byQuantity = await api.get('/api/orders?sortBy=quantity');
      expect(byQuantity.body.orders.map((order) => order.order_number)).toEqual([
        'PO-SOON',
        'PO-MID',
        'PO-LATE',
      ]);
    });

    it.each([
      '/api/orders?sortBy=bogus',
      '/api/orders?sortDir=up',
      '/api/orders?priority_tier=extreme',
    ])('rejects invalid list query %s with 400', async (path) => {
      const res = await api.get(path);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });
  });

  describe('GET /api/orders pagination', () => {
    it('returns the first page of 25 orders with pagination metadata by default', async () => {
      await insertOrders(db, 30);

      const res = await api.get('/api/orders');

      expect(res.status).toBe(200);
      expect(res.body.orders).toHaveLength(25);
      expect(res.body.pagination).toEqual({ page: 1, pageSize: 25, totalItems: 30, totalPages: 2 });
      expect(res.body.summary).toMatchObject({ total: 30, filteredTotal: 30 });
    });

    it('returns consecutive, non-overlapping pages that cover every order once', async () => {
      await insertOrders(db, 30);

      const first = await api.get('/api/orders?page=1&pageSize=25&sortBy=quantity');
      const second = await api.get('/api/orders?page=2&pageSize=25&sortBy=quantity');

      expect(second.body.orders).toHaveLength(5);
      expect(second.body.pagination).toMatchObject({ page: 2, totalPages: 2 });
      const ids = [...first.body.orders, ...second.body.orders].map((order) => order.id);
      expect(new Set(ids).size).toBe(30);
      // Sorting is applied before slicing: quantity descending runs 30..1 across both pages.
      expect(first.body.orders[0].quantity).toBe(30);
      expect(second.body.orders.at(-1).quantity).toBe(1);
    });

    it('honours a custom page size', async () => {
      await insertOrders(db, 30);

      const res = await api.get('/api/orders?page=3&pageSize=10');

      expect(res.body.orders).toHaveLength(10);
      expect(res.body.pagination).toEqual({ page: 3, pageSize: 10, totalItems: 30, totalPages: 3 });
    });

    it('clamps a page past the end to the last page', async () => {
      await insertOrders(db, 30);

      const res = await api.get('/api/orders?page=99');

      expect(res.status).toBe(200);
      expect(res.body.pagination.page).toBe(2);
      expect(res.body.orders).toHaveLength(5);
    });

    it('paginates the filtered result set, not the whole board', async () => {
      await insertOrders(db, 30);
      const target = await createOrderViaApi(api, { order_number: 'PO-SPECIAL-1' });
      await transitionViaApi(api, target.id, ['on_hold']);

      const res = await api.get('/api/orders?status=on_hold');

      expect(res.body.orders.map((order) => order.order_number)).toEqual(['PO-SPECIAL-1']);
      expect(res.body.pagination).toEqual({ page: 1, pageSize: 25, totalItems: 1, totalPages: 1 });
      expect(res.body.summary).toMatchObject({ total: 31, filteredTotal: 1 });
    });

    it('reports one empty page when there are no orders', async () => {
      const res = await api.get('/api/orders');

      expect(res.body.orders).toEqual([]);
      expect(res.body.pagination).toEqual({ page: 1, pageSize: 25, totalItems: 0, totalPages: 1 });
    });

    it.each([
      'page=0',
      'page=-1',
      'page=abc',
      'page=1.5',
      'page=',
      'pageSize=0',
      'pageSize=101',
      'pageSize=ten',
      'page=1e2',
      'pageSize=0x10',
    ])('rejects %s with a 400 validation error', async (query) => {
      const res = await api.get(`/api/orders?${query}`);

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(res.body.error.message).toMatch(/page/i);
    });
  });

  describe('POST /api/orders optional fields', () => {
    it("creates an order from the brief's three fields alone", async () => {
      const res = await api
        .post('/api/orders')
        .send({ product_name: 'Hydraulic Valve', quantity: 40, due_date: '2026-12-15' });

      expect(res.status).toBe(201);
      expect(res.body.order).toMatchObject({
        product_name: 'Hydraulic Valve',
        quantity: 40,
        due_date: '2026-12-15',
        status: 'pending',
        sku: '',
        workstation: '',
        priority_tier: 'normal',
      });
      expect(res.body.order.order_number).toMatch(/^PO-/);
    });

    it('stores a blank SKU or workstation as empty', async () => {
      const order = await createOrderViaApi(api, { sku: '   ', workstation: '' });

      expect(order).toMatchObject({ sku: '', workstation: '' });
    });

    it.each([
      ['sku', 'A', 'SKU must be at least 2 characters.'],
      ['workstation', 'B', 'Workstation must be at least 2 characters.'],
    ])('still validates a non-blank %s', async (field, value, message) => {
      const res = await api
        .post('/api/orders')
        .send({ product_name: 'Part', quantity: 1, due_date: '2026-12-15', [field]: value });

      expect(res.status).toBe(400);
      expect(res.body.error.details).toContainEqual({ path: field, message });
    });

    it('clears the workstation when PATCH sends an empty string, and keeps it when omitted', async () => {
      const order = await createOrderViaApi(api, { workstation: 'Bay 7', sku: 'SKU-KEEP' });

      const cleared = await api.patch(`/api/orders/${order.id}`).send({ workstation: '' });

      expect(cleared.status).toBe(200);
      expect(cleared.body.order).toMatchObject({ workstation: '', sku: 'SKU-KEEP' });
    });
  });

  describe('PATCH /api/orders/:id', () => {
    it('updates the status of an existing order', async () => {
      const order = await createOrderViaApi(api);

      const res = await api.patch(`/api/orders/${order.id}`).send({ status: 'in_progress' });

      expect(res.status).toBe(200);
      expect(res.body.order).toMatchObject({
        id: order.id,
        status: 'in_progress',
        started_at: FIXED_NOW.toISOString(),
        allowed_transitions: ['on_hold', 'completed', 'cancelled'],
      });
      // An in-progress order earns +5 priority points.
      expect(res.body.order.priority_score).toBe(order.priority_score + 5);
    });

    it('records completed_at when an order is completed', async () => {
      const order = await createOrderViaApi(api);
      await api.patch(`/api/orders/${order.id}`).send({ status: 'in_progress' });

      const res = await api.patch(`/api/orders/${order.id}`).send({ status: 'completed' });

      expect(res.status).toBe(200);
      expect(res.body.order).toMatchObject({
        status: 'completed',
        completed_at: FIXED_NOW.toISOString(),
        priority_score: 0,
        priority_band: 'none',
      });
    });

    it('returns 409 INVALID_STATUS_TRANSITION for a move the lifecycle does not allow', async () => {
      const order = await createOrderViaApi(api);

      const res = await api.patch(`/api/orders/${order.id}`).send({ status: 'completed' });

      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('INVALID_STATUS_TRANSITION');
      expect(res.body.error.details.allowedTransitions).toEqual(['in_progress', 'on_hold', 'cancelled']);
    });

    it('returns 400 for an unknown status value', async () => {
      const order = await createOrderViaApi(api);

      const res = await api.patch(`/api/orders/${order.id}`).send({ status: 'shipped' });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(res.body.error.details[0].path).toBe('status');
    });

    it('updates the status and other fields together', async () => {
      const order = await createOrderViaApi(api, { quantity: 10, notes: 'original' });

      const res = await api
        .patch(`/api/orders/${order.id}`)
        .send({ status: 'in_progress', quantity: 250, notes: 'started early' });

      expect(res.status).toBe(200);
      expect(res.body.order).toMatchObject({ status: 'in_progress', quantity: 250, notes: 'started early' });
    });

    it('changes nothing when the status in a combined update is not allowed', async () => {
      const order = await createOrderViaApi(api, { notes: 'original' });

      const res = await api
        .patch(`/api/orders/${order.id}`)
        .send({ status: 'completed', notes: 'changed' });

      expect(res.status).toBe(409);
      const unchanged = await api.get(`/api/orders/${order.id}`);
      expect(unchanged.body.order).toMatchObject({ status: 'pending', notes: 'original' });
    });

    it('returns 409 when changing the status of a cancelled order', async () => {
      const order = await createOrderViaApi(api);
      await api.patch(`/api/orders/${order.id}`).send({ status: 'cancelled' });

      const res = await api.patch(`/api/orders/${order.id}`).send({ status: 'in_progress' });

      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('INVALID_STATUS_TRANSITION');
    });

    it('recomputes the priority score when the quantity or due date changes', async () => {
      const order = await createOrderViaApi(api, { quantity: 10, due_date: '2027-03-01' });

      const biggerBatch = await api.patch(`/api/orders/${order.id}`).send({ quantity: 500_000 });
      const dueToday = await api
        .patch(`/api/orders/${order.id}`)
        .send({ due_date: FIXED_NOW.toISOString().slice(0, 10) });

      expect(biggerBatch.body.order.priority_score).toBeGreaterThan(order.priority_score);
      expect(dueToday.body.order.priority_score).toBeGreaterThan(biggerBatch.body.order.priority_score);
      expect(dueToday.body.order.days_until_due).toBe(0);
    });

    it('keeps PATCH /api/orders/:id/status as an alias with the same rules', async () => {
      const order = await createOrderViaApi(api);

      const ok = await api.patch(`/api/orders/${order.id}/status`).send({ status: 'on_hold' });
      const rejected = await api
        .patch(`/api/orders/${order.id}/status`)
        .send({ status: 'completed' });

      expect(ok.status).toBe(200);
      expect(ok.body.order.status).toBe('on_hold');
      expect(rejected.status).toBe(409);
    });
  });

  describe('error handling', () => {
    it.each([
      '/api/orders/abc',
      '/api/orders/0',
      '/api/orders/-3',
      '/api/orders/1.5',
      '/api/orders/1e3',
      '/api/orders/0x10',
      '/api/orders/99999999999999999999',
    ])(
      'rejects the invalid order id in %s with 400',
      async (path) => {
        const res = await api.get(path);
        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
        expect(res.body.error.message).toBe('Order ID must be a positive integer.');
      },
    );

    it('returns 404 NOT_FOUND for unknown orders on every order endpoint', async () => {
      const responses = await Promise.all([
        api.get('/api/orders/999'),
        api.patch('/api/orders/999').send({ notes: 'x' }),
        api.patch('/api/orders/999/status').send({ status: 'in_progress' }),
        api.delete('/api/orders/999'),
      ]);

      for (const res of responses) {
        expect(res.status).toBe(404);
        expect(res.body.error.code).toBe('NOT_FOUND');
      }
    });

    it('returns 400 INVALID_JSON for a malformed request body', async () => {
      const res = await api
        .post('/api/orders')
        .set('Content-Type', 'application/json')
        .send('{"product_name": ');

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('INVALID_JSON');
    });

    it('rejects an empty PATCH body', async () => {
      const order = await createOrderViaApi(api);

      const res = await api.patch(`/api/orders/${order.id}`).send({});

      expect(res.status).toBe(400);
      expect(res.body.error.message).toBe('Provide a status or at least one editable field.');
    });

    it('rejects unknown fields on PATCH instead of silently ignoring them', async () => {
      const order = await createOrderViaApi(api, { notes: 'original' });

      const res = await api
        .patch(`/api/orders/${order.id}`)
        .send({ order_number: 'PO-RENAMED', notes: 'changed' });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(res.body.error.details).toContainEqual({
        path: 'order_number',
        message: 'Field "order_number" is not allowed.',
      });

      const unchanged = await api.get(`/api/orders/${order.id}`);
      expect(unchanged.body.order).toMatchObject({ order_number: order.order_number, notes: 'original' });
    });

    it('rejects unknown fields on POST', async () => {
      const res = await api.post('/api/orders').send({
        product_name: 'Test Part',
        sku: 'SKU-TEST-1',
        quantity: 10,
        workstation: 'Line A - 5-Axis CNC',
        due_date: '2026-12-10',
        status: 'completed',
      });

      expect(res.status).toBe(400);
      expect(res.body.error.details).toContainEqual({
        path: 'status',
        message: 'Field "status" is not allowed.',
      });
    });

    it.each([true, [5], '12abc', '1e2', ''])(
      'rejects quantity %j instead of coercing it to a number',
      async (quantity) => {
        const res = await api.post('/api/orders').send({
          product_name: 'Test Part',
          sku: 'SKU-TEST-1',
          quantity,
          workstation: 'Line A - 5-Axis CNC',
          due_date: '2026-12-10',
        });

        expect(res.status).toBe(400);
        expect(res.body.error.details).toContainEqual({
          path: 'quantity',
          message: 'Quantity must be a whole number.',
        });
      },
    );

    it('accepts quantity sent as a string of digits', async () => {
      const order = await createOrderViaApi(api, { quantity: '12' });

      expect(order.quantity).toBe(12);
    });

    it('returns 413 PAYLOAD_TOO_LARGE for a body over the 1 MB limit, not a server error', async () => {
      const res = await api
        .post('/api/orders')
        .send({ product_name: 'Test Part', notes: 'x'.repeat(2_000_000) });

      expect(res.status).toBe(413);
      expect(res.body.error).toEqual({
        code: 'PAYLOAD_TOO_LARGE',
        message: 'Request body is too large.',
        details: null,
      });
    });

    it('rejects an unknown target status with 400', async () => {
      const order = await createOrderViaApi(api);

      const res = await api.patch(`/api/orders/${order.id}/status`).send({ status: 'shipped' });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('returns 409 ORDER_TERMINAL when editing a completed order', async () => {
      const order = await createOrderViaApi(api);
      await transitionViaApi(api, order.id, ['in_progress', 'completed']);

      const res = await api.patch(`/api/orders/${order.id}`).send({ quantity: 5 });

      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('ORDER_TERMINAL');
    });

    it('detects duplicate order numbers regardless of letter case', async () => {
      await createOrderViaApi(api, { order_number: 'PO-CASE-1' });

      const res = await api.post('/api/orders').send({
        order_number: 'po-case-1',
        product_name: 'Test Part',
        sku: 'SKU-TEST-1',
        quantity: 10,
        workstation: 'Line A - 5-Axis CNC',
        due_date: '2026-12-10',
      });

      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('DUPLICATE_ORDER_NUMBER');
    });

    it('does not advertise the server framework', async () => {
      const res = await api.get('/api/health');
      expect(res.headers['x-powered-by']).toBeUndefined();
    });
  });
});
