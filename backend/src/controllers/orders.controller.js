import {
  createOrderSchema,
  listOrdersQuerySchema,
  orderIdParamSchema,
  updateOrderSchema,
  updateStatusSchema,
} from '../validation/order.schemas.js';

export function createOrdersController(ordersService) {
  function listOrders(req, res) {
    const query = listOrdersQuerySchema.parse(req.query);
    const result = ordersService.listOrders(query);
    res.status(200).json(result);
  }

  function getOrder(req, res) {
    const { id } = orderIdParamSchema.parse(req.params);
    const order = ordersService.getOrderById(id);
    res.status(200).json({ order });
  }

  function createOrder(req, res) {
    const payload = createOrderSchema.parse(req.body);
    const order = ordersService.createOrder(payload);
    res.status(201).json({ order });
  }

  function updateOrder(req, res) {
    const { id } = orderIdParamSchema.parse(req.params);
    const payload = updateOrderSchema.parse(req.body);
    const order = ordersService.updateOrder(id, payload);
    res.status(200).json({ order });
  }

  function transitionStatus(req, res) {
    const { id } = orderIdParamSchema.parse(req.params);
    const { status } = updateStatusSchema.parse(req.body);
    const order = ordersService.transitionOrderStatus(id, status);
    res.status(200).json({ order });
  }

  function deleteOrder(req, res) {
    const { id } = orderIdParamSchema.parse(req.params);
    ordersService.deleteOrder(id);
    res.status(204).send();
  }

  return {
    listOrders,
    getOrder,
    createOrder,
    updateOrder,
    transitionStatus,
    deleteOrder,
  };
}
