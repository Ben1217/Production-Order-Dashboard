import express from 'express';
import cors from 'cors';
import { createOrdersRepository } from './repositories/orders.repository.js';
import { createOrdersService } from './services/orders.service.js';
import { createOrdersController } from './controllers/orders.controller.js';
import { createOrdersRouter } from './routes/orders.routes.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';

/**
 * Builds an Express application wired to the supplied SQLite database instance.
 */
export function createApp({
  db,
  nowFn = () => new Date(),
  corsOrigin = process.env.CORS_ORIGIN || 'http://localhost:5173',
} = {}) {
  if (!db) {
    throw new Error('createApp requires a database instance.');
  }

  const app = express();

  app.use(cors({ origin: corsOrigin }));
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.status(200).json({
      status: 'ok',
      timestamp: nowFn().toISOString(),
    });
  });

  const ordersRepository = createOrdersRepository(db);
  const ordersService = createOrdersService({ ordersRepository, nowFn });
  const ordersController = createOrdersController(ordersService);

  app.use('/api/orders', createOrdersRouter(ordersController));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
