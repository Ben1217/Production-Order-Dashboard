import { Router } from 'express';
import { asyncHandler } from '../middleware/asyncHandler.js';

export function createOrdersRouter(ordersController) {
  const router = Router();

  router.get('/', asyncHandler(ordersController.listOrders));
  // Before '/:id', which would otherwise take "export.csv" as an order id.
  router.get('/export.csv', asyncHandler(ordersController.exportOrders));
  router.get('/:id', asyncHandler(ordersController.getOrder));
  router.get('/:id/activity', asyncHandler(ordersController.listActivity));
  router.post('/', asyncHandler(ordersController.createOrder));
  router.patch('/:id', asyncHandler(ordersController.updateOrder));
  router.patch('/:id/status', asyncHandler(ordersController.transitionStatus));
  router.delete('/:id', asyncHandler(ordersController.deleteOrder));

  return router;
}
