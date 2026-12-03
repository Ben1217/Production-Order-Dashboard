import { Router } from 'express';
import { asyncHandler } from '../middleware/asyncHandler.js';

export function createOrdersRouter(ordersController) {
  const router = Router();

  router.get('/', asyncHandler(ordersController.listOrders));
  router.get('/:id', asyncHandler(ordersController.getOrder));
  router.post('/', asyncHandler(ordersController.createOrder));
  router.patch('/:id', asyncHandler(ordersController.updateOrder));
  router.patch('/:id/status', asyncHandler(ordersController.transitionStatus));
  router.delete('/:id', asyncHandler(ordersController.deleteOrder));

  return router;
}
