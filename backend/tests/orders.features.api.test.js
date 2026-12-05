import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTestContext } from './helpers/testApp.js';
import { TEST_DIALECT } from './helpers/testDatabase.js';

const FIXED_NOW = new Date('2026-12-02T10:00:00.000Z');

describe(`Order features API (${TEST_DIALECT})`, () => {
  let db;
  let app;
  let api;

  beforeEach(async () => {
    ({ db, app, api } = await createTestContext({ nowFn: () => FIXED_NOW }));
  });

  afterEach(async () => {
    await db.close();
  });

  async function createOrder(overrides = {}) {
    const res = await api.post('/api/orders').send({
      product_name: 'Bracket',
      sku: 'SKU-1',
      quantity: 100,
      workstation: 'Line A',
      priority_tier: 'normal',
      due_date: '2026-12-10',
      ...overrides,
    });
    expect(res.status).toBe(201);
    return res.body.order;
  }

  function patchOrder(id, body) {
    return api.patch(`/api/orders/${id}`).send(body);
  }

  async function setStatus(id, status) {
    const res = await api.patch(`/api/orders/${id}/status`).send({ status });
    expect(res.status).toBe(200);
    return res.body.order;
  }

  async function startedOrder(overrides = {}) {
    const order = await createOrder(overrides);
    return setStatus(order.id, 'in_progress');
  }

  describe('production quantity tracking', () => {
    it('starts every new order at 0 produced with its full quantity remaining', async () => {
      expect(await createOrder({ quantity: 80 })).toMatchObject({
        completed_quantity: 0,
        remaining_quantity: 80,
        progress_percent: 0,
      });
    });

    it('records produced units on a started order and recalculates progress', async () => {
      const order = await startedOrder({ quantity: 80 });

      const res = await patchOrder(order.id, { completed_quantity: 20 });

      expect(res.status).toBe(200);
      expect(res.body.order).toMatchObject({ completed_quantity: 20, remaining_quantity: 60, progress_percent: 25 });
    });

    it.each([81, -1, 2.5, 'ten', null])('rejects a produced quantity of %j and changes nothing', async (value) => {
      const order = await startedOrder({ quantity: 80 });

      const res = await patchOrder(order.id, { completed_quantity: value });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(res.body.error.details[0].path).toBe('completed_quantity');
      expect((await api.get(`/api/orders/${order.id}`)).body.order.completed_quantity).toBe(0);
    });

    it('refuses to record production before the order is started', async () => {
      const order = await createOrder();

      const res = await patchOrder(order.id, { completed_quantity: 5 });

      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('ORDER_NOT_STARTED');
    });

    it('accepts produced units sent together with the start', async () => {
      const order = await createOrder();

      const res = await patchOrder(order.id, { status: 'in_progress', completed_quantity: 5 });

      expect(res.status).toBe(200);
      expect(res.body.order).toMatchObject({ status: 'in_progress', completed_quantity: 5 });
    });

    it('will not lower the planned quantity below the units already produced', async () => {
      const order = await startedOrder({ quantity: 100 });
      await patchOrder(order.id, { completed_quantity: 30 });

      const tooLow = await patchOrder(order.id, { quantity: 20 });
      expect(tooLow.status).toBe(400);
      expect(tooLow.body.error.details).toEqual([
        { path: 'quantity', message: 'Quantity cannot be less than the 30 units already produced.' },
      ]);

      const exact = await patchOrder(order.id, { quantity: 30 });
      expect(exact.status).toBe(200);
      expect(exact.body.order).toMatchObject({ quantity: 30, completed_quantity: 30, progress_percent: 100 });
    });

    it('fills the produced quantity to the plan when an order is completed', async () => {
      const order = await startedOrder({ quantity: 100 });
      await patchOrder(order.id, { completed_quantity: 30 });

      const completed = await setStatus(order.id, 'completed');

      expect(completed).toMatchObject({ completed_quantity: 100, remaining_quantity: 0, progress_percent: 100 });
    });

    it('records a short run when the produced count is sent with the completion', async () => {
      const order = await startedOrder({ quantity: 100 });

      const res = await patchOrder(order.id, { status: 'completed', completed_quantity: 90 });

      expect(res.status).toBe(200);
      expect(res.body.order).toMatchObject({ status: 'completed', completed_quantity: 90, remaining_quantity: 10 });
    });

    it('keeps finished orders read-only, including produced units', async () => {
      const order = await startedOrder();
      await setStatus(order.id, 'completed');

      const res = await patchOrder(order.id, { completed_quantity: 1 });

      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('ORDER_TERMINAL');
    });
  });

  describe('order detail and history', () => {
    it('explains the priority score of a single order', async () => {
      const order = await createOrder({ priority_tier: 'high', due_date: '2026-12-04', quantity: 100 });

      const res = await api.get(`/api/orders/${order.id}`);

      expect(res.status).toBe(200);
      const { priority_score: score, priority_breakdown: breakdown } = res.body.order;
      expect(breakdown.factors.map(({ factor, points }) => [factor, points])).toEqual([
        ['tier', 45],
        ['due_date', 16],
        ['quantity', 5],
        ['status', 0],
      ]);
      expect(breakdown).toMatchObject({ raw_score: score, note: null });
    });

    it('leaves the breakdown out of list pages to keep them small', async () => {
      await createOrder();

      const res = await api.get('/api/orders');

      expect(res.body.orders[0]).not.toHaveProperty('priority_breakdown');
      expect(res.body.orders[0]).toHaveProperty('progress_percent', 0);
    });

    it('records creation, edits, production and status changes, newest first, with who made them', async () => {
      const order = await createOrder({ quantity: 100, notes: '' });
      await patchOrder(order.id, { notes: 'Use the new fixture', quantity: 120, sku: 'SKU-1' });
      await setStatus(order.id, 'in_progress');
      await patchOrder(order.id, { completed_quantity: 30 });
      await setStatus(order.id, 'completed');

      const res = await api.get(`/api/orders/${order.id}/activity`);

      expect(res.status).toBe(200);
      expect(res.body.activity.map(({ event_type, actor, details }) => ({ event_type, actor, details }))).toEqual([
        { event_type: 'status_changed', actor: 'planner', details: { from: 'in_progress', to: 'completed' } },
        { event_type: 'production_recorded', actor: 'planner', details: { from: 30, to: 120, quantity: 120 } },
        { event_type: 'production_recorded', actor: 'planner', details: { from: 0, to: 30, quantity: 120 } },
        { event_type: 'status_changed', actor: 'planner', details: { from: 'pending', to: 'in_progress' } },
        {
          event_type: 'updated',
          actor: 'planner',
          // The unchanged SKU is not listed.
          details: { changes: { quantity: { from: 100, to: 120 }, notes: { from: '', to: 'Use the new fixture' } } },
        },
        {
          event_type: 'created',
          actor: 'planner',
          details: { order_number: order.order_number, quantity: 100, priority_tier: 'normal', due_date: '2026-12-10' },
        },
      ]);
      expect(res.body.activity[0]).toMatchObject({ order_id: order.id, created_at: FIXED_NOW.toISOString() });
    });

    it('records nothing when an edit changes no value', async () => {
      const order = await createOrder({ notes: 'same' });

      await patchOrder(order.id, { notes: 'same' });

      const res = await api.get(`/api/orders/${order.id}/activity`);
      expect(res.body.activity.map(({ event_type }) => event_type)).toEqual(['created']);
    });

    it('returns 404 for the history of an order that does not exist', async () => {
      const res = await api.get('/api/orders/9999/activity');

      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('NOT_FOUND');
    });
  });

  describe('dashboard filters and summary', () => {
    async function createDueOrders() {
      const overdue = await createOrder({ order_number: 'PO-LATE', due_date: '2026-12-01', priority_tier: 'urgent' });
      const today = await createOrder({ order_number: 'PO-TODAY', due_date: '2026-12-02' });
      const inSeven = await createOrder({ order_number: 'PO-WEEK', due_date: '2026-12-09' });
      await createOrder({ order_number: 'PO-LATER', due_date: '2026-12-10' });
      const finishedLate = await startedOrder({ order_number: 'PO-DONE', due_date: '2026-11-30', quantity: 50 });
      await setStatus(finishedLate.id, 'completed');
      return { overdue, today, inSeven };
    }

    function orderNumbers(res) {
      return res.body.orders.map(({ order_number }) => order_number).sort();
    }

    it('lists only overdue orders, or only those due within 7 days', async () => {
      await createDueOrders();

      const overdue = await api.get('/api/orders?due=overdue');
      expect(orderNumbers(overdue)).toEqual(['PO-LATE']);
      expect(overdue.body.summary).toMatchObject({ filteredTotal: 1, total: 5 });

      const dueSoon = await api.get('/api/orders?due=due_soon');
      expect(orderNumbers(dueSoon)).toEqual(['PO-TODAY', 'PO-WEEK']);

      expect(orderNumbers(await api.get('/api/orders?due=all'))).toHaveLength(5);
    });

    it('combines the due filter with the other filters', async () => {
      await createDueOrders();

      const res = await api.get('/api/orders?due=due_soon&search=week');

      expect(orderNumbers(res)).toEqual(['PO-WEEK']);
    });

    it('rejects an unknown due filter', async () => {
      const res = await api.get('/api/orders?due=later');

      expect(res.status).toBe(400);
      expect(res.body.error.details[0].path).toBe('due');
    });

    it('summarizes deadlines, orders needing attention and planned versus produced units', async () => {
      const { inSeven } = await createDueOrders();
      await setStatus(inSeven.id, 'on_hold');

      const { summary } = (await api.get('/api/orders?status=pending')).body;

      expect(summary.dueSoonCount).toBe(2);
      expect(summary.attention.count).toBe(2);
      expect(summary.attention.orders.map(({ order_number, reasons }) => [order_number, reasons])).toEqual([
        // Urgent and a day late: 65 + 37 + 5 = 107, kept at 100, so it is also critical.
        ['PO-LATE', ['overdue', 'critical']],
        ['PO-WEEK', ['on_hold']],
      ]);
      expect(summary.production).toEqual({
        plannedUnits: 450,
        completedUnits: 50,
        remainingUnits: 400,
        completionPercent: 11,
        byWorkstation: [{ workstation: 'Line A', plannedUnits: 450, completedUnits: 50, orderCount: 5 }],
      });
    });
  });

  describe('CSV export', () => {
    function csvLines(res) {
      return res.text.replace(/^﻿/, '').split('\r\n').filter((line) => line !== '');
    }

    it('downloads every order matching the filters in list order, not just one page', async () => {
      await createOrder({ order_number: 'PO-A', priority_tier: 'high', due_date: '2026-12-20' });
      await createOrder({ order_number: 'PO-B', priority_tier: 'high', due_date: '2026-12-03' });
      await createOrder({ order_number: 'PO-C', priority_tier: 'low' });

      const res = await api.get('/api/orders/export.csv?priority_tier=high&pageSize=1&page=2');

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toBe('text/csv; charset=utf-8');
      expect(res.headers['content-disposition']).toBe('attachment; filename="production-orders-2026-12-02.csv"');
      const lines = csvLines(res);
      expect(lines[0]).toBe(
        'Order number,Product,SKU,Workstation,Priority tier,Status,Planned quantity,Produced quantity,' +
          'Remaining quantity,Progress %,Due date,Days until due,Overdue,Priority score,Priority band,' +
          'Started at,Completed at,Created at,Updated at,Notes',
      );
      expect(lines.slice(1).map((line) => line.split(',')[0])).toEqual(['PO-B', 'PO-A']);
      expect(lines[1].split(',').slice(4, 13)).toEqual(['high', 'pending', '100', '0', '100', '0', '2026-12-03', '1', 'false']);
    });

    it('applies the due filter too', async () => {
      await createOrder({ order_number: 'PO-LATE', due_date: '2026-12-01' });
      await createOrder({ order_number: 'PO-LATER', due_date: '2026-12-30' });

      const res = await api.get('/api/orders/export.csv?due=overdue');

      expect(csvLines(res).slice(1).map((line) => line.split(',')[0])).toEqual(['PO-LATE']);
    });

    it('lets the dashboard on another origin read the file name', async () => {
      const res = await api.get('/api/orders/export.csv').set('Origin', 'http://localhost:5173');

      expect(res.headers['access-control-expose-headers']).toBe('Content-Disposition');
    });

    it('requires sign-in', async () => {
      const res = await request(app).get('/api/orders/export.csv');

      expect(res.status).toBe(401);
    });

    it('validates the filters like the list does', async () => {
      const res = await api.get('/api/orders/export.csv?sortBy=bogus');

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });
  });

  // PostgreSQL's INTEGER ids and text columns hold less than JavaScript numbers and strings.
  // Such input must get the same 400 on both databases instead of reaching SQL (a 500 there).
  describe('input the database cannot hold', () => {
    const TOO_LARGE_ID = 2_147_483_648; // one more than a PostgreSQL INTEGER allows
    const NUL = '\u0000';

    it.each([
      ['GET /:id', () => api.get(`/api/orders/${TOO_LARGE_ID}`)],
      ['GET /:id/activity', () => api.get(`/api/orders/${TOO_LARGE_ID}/activity`)],
      ['PATCH /:id', () => api.patch(`/api/orders/${TOO_LARGE_ID}`).send({ notes: 'x' })],
      ['PATCH /:id/status', () => api.patch(`/api/orders/${TOO_LARGE_ID}/status`).send({ status: 'in_progress' })],
      ['DELETE /:id', () => api.delete(`/api/orders/${TOO_LARGE_ID}`)],
    ])('rejects an order id too large for the database on %s with 400', async (_route, send) => {
      const res = await send();

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(res.body.error.message).toBe('Order ID must be a positive integer.');
    });

    it('still looks up the largest id the database can hold', async () => {
      const res = await api.get('/api/orders/2147483647');

      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('NOT_FOUND');
    });

    it.each([
      ['product_name', 'Product name'],
      ['sku', 'SKU'],
      ['workstation', 'Workstation'],
      ['notes', 'Notes'],
    ])('refuses a %s containing a NUL character, on create and on edit', async (field, label) => {
      const expected = { path: field, message: `${label} cannot contain a null character.` };
      const order = await createOrder();

      const created = await api
        .post('/api/orders')
        .send({ product_name: 'Bracket', quantity: 10, due_date: '2026-12-10', [field]: `Line${NUL}A` });
      const edited = await patchOrder(order.id, { [field]: `Line${NUL}A` });

      expect(created.status).toBe(400);
      expect(created.body.error.details).toContainEqual(expected);
      expect(edited.status).toBe(400);
      expect(edited.body.error.details).toContainEqual(expected);
    });

    it.each(['search', 'workstation'])(
      'refuses a %s filter containing a NUL character, on the list and the export',
      async (param) => {
        const listed = await api.get('/api/orders').query({ [param]: `Line${NUL}A` });
        const exported = await api.get('/api/orders/export.csv').query({ [param]: `Line${NUL}A` });

        expect(listed.status).toBe(400);
        expect(listed.body.error.code).toBe('VALIDATION_ERROR');
        expect(exported.status).toBe(400);
        expect(exported.body.error.code).toBe('VALIDATION_ERROR');
      },
    );
  });
});
