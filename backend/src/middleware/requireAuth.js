import { UnauthorizedError } from './errorHandler.js';

const BEARER_HEADER = /^Bearer\s+(\S+)$/i;
const INVALID_TOKEN_CODES = new Set(['INVALID_TOKEN', 'TOKEN_EXPIRED']);

/**
 * Lets a request through only with a valid `Authorization: Bearer <token>` header and puts
 * the signed-in user on `req.user`. 401 responses carry a WWW-Authenticate challenge
 * (RFC 6750): plain `Bearer` when no token was sent, `error="invalid_token"` when it was bad.
 */
export function createRequireAuth(authService) {
  return async function requireAuth(req, res, next) {
    try {
      const match = BEARER_HEADER.exec(req.get('authorization') ?? '');
      if (!match) {
        res.set('WWW-Authenticate', 'Bearer');
        throw new UnauthorizedError('Sign in to continue.', 'AUTH_REQUIRED');
      }
      req.user = await authService.verifyToken(match[1]);
      next();
    } catch (error) {
      if (INVALID_TOKEN_CODES.has(error?.code)) {
        res.set('WWW-Authenticate', 'Bearer error="invalid_token"');
      }
      next(error);
    }
  };
}
