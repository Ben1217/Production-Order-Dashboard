import request from 'supertest';
import { createApp } from '../../src/app.js';
import { createUsersRepository } from '../../src/repositories/users.repository.js';
import { createAuthService } from '../../src/services/auth.service.js';
import { createTestDatabase } from './testDatabase.js';

export const TEST_JWT_SECRET = 'test-only-signing-secret-of-at-least-32-chars';
export const TEST_USER = Object.freeze({ username: 'planner', password: 'correct-horse-battery' });
/** bcrypt's lowest cost keeps the suite fast; the server uses 12 (see src/config/env.js). */
export const TEST_BCRYPT_ROUNDS = 4;

export function createTestAuthService(db, { nowFn = () => new Date(), tokenTtlSeconds = 3600 } = {}) {
  return createAuthService({
    usersRepository: createUsersRepository(db),
    jwtSecret: TEST_JWT_SECRET,
    tokenTtlSeconds,
    bcryptRounds: TEST_BCRYPT_ROUNDS,
    nowFn,
  });
}

/**
 * An app on a fresh, empty database of the dialect under test (see testDatabase.js) with one
 * user (TEST_USER), a valid token for that user, and `api`: a Supertest agent that sends the
 * token with every request.
 */
export async function createTestContext({ nowFn = () => new Date(), tokenTtlSeconds, appOptions = {} } = {}) {
  const db = await createTestDatabase();
  const authService = createTestAuthService(db, { nowFn, tokenTtlSeconds });
  await authService.ensureUser(TEST_USER);

  const app = createApp({ db, authService, nowFn, ...appOptions });
  const { token } = await authService.login(TEST_USER);
  const api = request.agent(app).set('Authorization', `Bearer ${token}`);

  return { db, app, authService, token, api };
}
