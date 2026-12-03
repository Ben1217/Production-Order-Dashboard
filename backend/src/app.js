import express from 'express';
import cors from 'cors';
import { createOrdersRepository } from './repositories/orders.repository.js';
import { createOrdersService } from './services/orders.service.js';
import { createOrdersController } from './controllers/orders.controller.js';
import { createOrdersRouter } from './routes/orders.routes.js';
import { createAuthController } from './controllers/auth.controller.js';
import { createAuthRouter } from './routes/auth.routes.js';
import { createRequireAuth } from './middleware/requireAuth.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';

/**
 * Builds an Express application wired to the supplied SQLite database and auth service.
 * Configuration comes in as arguments (see server.js and src/config/env.js); the app
 * itself never reads environment variables.
 *
 * @param {{
 *   db: import('node:sqlite').DatabaseSync,
 *   authService: ReturnType<typeof import('./services/auth.service.js').createAuthService>,
 *   nowFn?: () => Date,
 *   corsOrigins?: string[],
 *   trustProxy?: number | false,
 *   loginRateLimit?: { windowMs: number, limit: number },
 * }} options
 */
export function createApp({
  db,
  authService,
  nowFn = () => new Date(),
  corsOrigins = ['http://localhost:5173'],
  trustProxy = false,
  loginRateLimit,
} = {}) {
  if (!db) {
    throw new Error('createApp requires a database instance.');
  }
  if (!authService) {
    throw new Error('createApp requires an authService.');
  }

  const app = express();
  app.disable('x-powered-by');
  // Number of reverse proxies whose X-Forwarded-For entry is trusted for req.ip (login rate limit).
  app.set('trust proxy', trustProxy);

  app.use(cors({ origin: corsOrigins }));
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

  app.use('/api/auth', createAuthRouter(createAuthController(authService), { loginRateLimit }));
  // Every order endpoint requires a valid bearer token.
  app.use('/api/orders', createRequireAuth(authService), createOrdersRouter(ordersController));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
