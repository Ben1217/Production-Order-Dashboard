import {
  createOrderSchema,
  listOrdersQuerySchema,
  orderIdParamSchema,
  updateOrderSchema,
  updateStatusSchema,
} from '../validation/order.schemas.js';
import { toCsv } from '../utils/csv.js';

/** Columns of the CSV export, in order. */
const ORDER_CSV_COLUMNS = Object.freeze([
  { header: 'Order number', value: (order) => order.order_number },
  { header: 'Product', value: (order) => order.product_name },
  { header: 'SKU', value: (order) => order.sku },
  { header: 'Workstation', value: (order) => order.workstation },
  { header: 'Priority tier', value: (order) => order.priority_tier },
  { header: 'Status', value: (order) => order.status },
  { header: 'Planned quantity', value: (order) => order.quantity },
  { header: 'Produced quantity', value: (order) => order.completed_quantity },
  { header: 'Remaining quantity', value: (order) => order.remaining_quantity },
  { header: 'Progress %', value: (order) => order.progress_percent },
  { header: 'Due date', value: (order) => order.due_date },
  { header: 'Days until due', value: (order) => order.days_until_due },
  { header: 'Overdue', value: (order) => order.is_overdue },
  { header: 'Priority score', value: (order) => order.priority_score },
  { header: 'Priority band', value: (order) => order.priority_band },
  { header: 'Started at', value: (order) => order.started_at },
  { header: 'Completed at', value: (order) => order.completed_at },
  { header: 'Created at', value: (order) => order.created_at },
  { header: 'Updated at', value: (order) => order.updated_at },
  { header: 'Notes', value: (order) => order.notes },
]);

/** A byte order mark, so Excel reads the file as UTF-8. */
const UTF8_BOM = '﻿';

/** Who is making the change, for the order's history (set by requireAuth). */
function changeContext(req) {
  return { actor: req.user?.username ?? '' };
}

export function createOrdersController(ordersService) {
  async function listOrders(req, res) {
    const query = listOrdersQuerySchema.parse(req.query);
    const result = await ordersService.listOrders(query);
    res.status(200).json(result);
  }

  /** The orders the list shows for the same filters and sort, every page, as a CSV download. */
  async function exportOrders(req, res) {
    const query = listOrdersQuerySchema.parse(req.query);
    const { orders, generatedAt } = await ordersService.exportOrders(query);
    const filename = `production-orders-${generatedAt.toISOString().slice(0, 10)}.csv`;

    res
      .status(200)
      .set('Content-Type', 'text/csv; charset=utf-8')
      .set('Content-Disposition', `attachment; filename="${filename}"`)
      .send(UTF8_BOM + toCsv(orders, ORDER_CSV_COLUMNS));
  }

  async function getOrder(req, res) {
    const { id } = orderIdParamSchema.parse(req.params);
    const order = await ordersService.getOrderById(id);
    res.status(200).json({ order });
  }

  async function listActivity(req, res) {
    const { id } = orderIdParamSchema.parse(req.params);
    const activity = await ordersService.listOrderActivity(id);
    res.status(200).json({ activity });
  }

  async function createOrder(req, res) {
    const payload = createOrderSchema.parse(req.body);
    const order = await ordersService.createOrder(payload, changeContext(req));
    res.status(201).json({ order });
  }

  async function updateOrder(req, res) {
    const { id } = orderIdParamSchema.parse(req.params);
    const payload = updateOrderSchema.parse(req.body);
    const order = await ordersService.updateOrder(id, payload, changeContext(req));
    res.status(200).json({ order });
  }

  async function transitionStatus(req, res) {
    const { id } = orderIdParamSchema.parse(req.params);
    const { status } = updateStatusSchema.parse(req.body);
    const order = await ordersService.transitionOrderStatus(id, status, changeContext(req));
    res.status(200).json({ order });
  }

  async function deleteOrder(req, res) {
    const { id } = orderIdParamSchema.parse(req.params);
    await ordersService.deleteOrder(id);
    res.status(204).send();
  }

  return {
    listOrders,
    exportOrders,
    getOrder,
    listActivity,
    createOrder,
    updateOrder,
    transitionStatus,
    deleteOrder,
  };
}
