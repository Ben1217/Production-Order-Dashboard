import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { asyncHandler } from '../middleware/asyncHandler.js';

/** Failed sign-ins allowed per client address in each window. Successful ones don't count. */
export const DEFAULT_LOGIN_RATE_LIMIT = Object.freeze({ windowMs: 15 * 60 * 1000, limit: 10 });

function createLoginLimiter({ windowMs, limit }) {
  const minutes = Math.ceil(windowMs / 60_000);
  return rateLimit({
    windowMs,
    limit,
    skipSuccessfulRequests: true,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, res, _next, options) => {
      res.status(options.statusCode).json({
        error: {
          code: 'TOO_MANY_LOGIN_ATTEMPTS',
          message: `Too many failed sign-in attempts. Try again in ${minutes} minutes.`,
          details: null,
        },
      });
    },
  });
}

export function createAuthRouter(authController, { loginRateLimit = DEFAULT_LOGIN_RATE_LIMIT } = {}) {
  const router = Router();
  router.post('/login', createLoginLimiter(loginRateLimit), asyncHandler(authController.login));
  return router;
}
