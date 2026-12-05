import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { SignJWT, decodeJwt } from 'jose';
import { TEST_JWT_SECRET, TEST_USER, createTestContext } from './helpers/testApp.js';

const FIXED_NOW = new Date('2026-12-02T10:00:00.000Z');
const ONE_HOUR_SECONDS = 3600;

function login(app, body) {
  return request(app).post('/api/auth/login').send(body);
}

function base64url(value) {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

describe('Authentication', () => {
  describe('POST /api/auth/login', () => {
    it('returns a signed bearer token for valid credentials', async () => {
      const { app } = await createTestContext({ nowFn: () => FIXED_NOW, tokenTtlSeconds: ONE_HOUR_SECONDS });

      const res = await login(app, TEST_USER);

      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        token: expect.any(String),
        token_type: 'Bearer',
        expires_at: '2026-12-02T11:00:00.000Z',
        user: { username: TEST_USER.username },
      });
      const claims = decodeJwt(res.body.token);
      expect(claims.exp - claims.iat).toBe(ONE_HOUR_SECONDS);
      expect(claims).not.toHaveProperty('password');
    });

    it('treats the username as case-insensitive', async () => {
      const { app } = await createTestContext();

      const res = await login(app, { ...TEST_USER, username: TEST_USER.username.toUpperCase() });

      expect(res.status).toBe(200);
      expect(res.body.user.username).toBe(TEST_USER.username);
    });

    it('returns the same 401 for a wrong password and an unknown user', async () => {
      const { app } = await createTestContext();

      const wrongPassword = await login(app, { ...TEST_USER, password: 'not-the-password' });
      const unknownUser = await login(app, { username: 'nobody', password: TEST_USER.password });

      expect(wrongPassword.status).toBe(401);
      expect(wrongPassword.body).toEqual({
        error: { code: 'INVALID_CREDENTIALS', message: 'Incorrect username or password.', details: null },
      });
      expect(unknownUser.status).toBe(401);
      expect(unknownUser.body).toEqual(wrongPassword.body);
    });

    it.each([
      [{ username: TEST_USER.username }, 'password', 'Enter your password.'],
      [{ password: TEST_USER.password }, 'username', 'Enter your username.'],
      [{ username: '   ', password: TEST_USER.password }, 'username', 'Enter your username.'],
      // PostgreSQL text cannot hold NUL, so it must be refused before the user lookup.
      [{ username: 'planner\u0000', password: TEST_USER.password }, 'username', 'Username cannot contain a null character.'],
    ])('rejects %j with 400 VALIDATION_ERROR', async (body, path, message) => {
      const { app } = await createTestContext();

      const res = await login(app, body);

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(res.body.error.details).toContainEqual({ path, message });
    });

    it('rejects unknown fields in the login body', async () => {
      const { app } = await createTestContext();

      const res = await login(app, { ...TEST_USER, role: 'admin' });

      expect(res.status).toBe(400);
      expect(res.body.error.details).toContainEqual({ path: 'role', message: 'Field "role" is not allowed.' });
    });

    it('blocks an address after too many failed attempts, without counting successful logins', async () => {
      const { app } = await createTestContext({ appOptions: { loginRateLimit: { limit: 3, windowMs: 60_000 } } });

      await login(app, TEST_USER);
      await login(app, TEST_USER);
      for (let attempt = 0; attempt < 3; attempt += 1) {
        expect((await login(app, { ...TEST_USER, password: 'wrong-guess' })).status).toBe(401);
      }
      const blocked = await login(app, TEST_USER);

      expect(blocked.status).toBe(429);
      expect(blocked.body.error.code).toBe('TOO_MANY_LOGIN_ATTEMPTS');
      expect(blocked.headers['retry-after']).toBeDefined();
    });
  });

  describe('protected order endpoints', () => {
    it.each([
      ['get', '/api/orders'],
      ['get', '/api/orders/1'],
      ['post', '/api/orders'],
      ['patch', '/api/orders/1'],
      ['patch', '/api/orders/1/status'],
      ['delete', '/api/orders/1'],
    ])('%s %s returns 401 AUTH_REQUIRED without a token', async (method, path) => {
      const { app } = await createTestContext();

      const res = await request(app)[method](path).send({});

      expect(res.status).toBe(401);
      expect(res.headers['www-authenticate']).toBe('Bearer');
      expect(res.body.error).toEqual({ code: 'AUTH_REQUIRED', message: 'Sign in to continue.', details: null });
    });

    it('treats a non-Bearer Authorization header as missing', async () => {
      const { app } = await createTestContext();

      const res = await request(app).get('/api/orders').set('Authorization', 'Basic cGxhbm5lcjpwYXNz');

      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('AUTH_REQUIRED');
    });

    it('serves orders with a valid token', async () => {
      const { api } = await createTestContext();

      const res = await api.get('/api/orders');

      expect(res.status).toBe(200);
      expect(res.body.orders).toEqual([]);
    });

    it('keeps the health check public', async () => {
      const { app } = await createTestContext();

      expect((await request(app).get('/api/health')).status).toBe(200);
    });
  });

  describe('token validation', () => {
    async function getOrdersWith(app, token) {
      return request(app).get('/api/orders').set('Authorization', `Bearer ${token}`);
    }

    function expectInvalidToken(res) {
      expect(res.status).toBe(401);
      expect(res.headers['www-authenticate']).toBe('Bearer error="invalid_token"');
      expect(res.body.error).toEqual({
        code: 'INVALID_TOKEN',
        message: 'Your session is not valid. Please sign in again.',
        details: null,
      });
    }

    it('rejects an expired token with 401 TOKEN_EXPIRED', async () => {
      let now = FIXED_NOW;
      const { app, token } = await createTestContext({ nowFn: () => now, tokenTtlSeconds: ONE_HOUR_SECONDS });

      now = new Date(FIXED_NOW.getTime() + (ONE_HOUR_SECONDS + 1) * 1000);
      const res = await getOrdersWith(app, token);

      expect(res.status).toBe(401);
      expect(res.headers['www-authenticate']).toBe('Bearer error="invalid_token"');
      expect(res.body.error).toEqual({
        code: 'TOKEN_EXPIRED',
        message: 'Your session has expired. Please sign in again.',
        details: null,
      });
    });

    it('accepts the token until it expires', async () => {
      let now = FIXED_NOW;
      const { app, token } = await createTestContext({ nowFn: () => now, tokenTtlSeconds: ONE_HOUR_SECONDS });

      now = new Date(FIXED_NOW.getTime() + (ONE_HOUR_SECONDS - 60) * 1000);

      expect((await getOrdersWith(app, token)).status).toBe(200);
    });

    it('rejects a token whose payload was edited', async () => {
      const { app, token } = await createTestContext();
      const [header, , signature] = token.split('.');
      const forgedPayload = base64url({ ...decodeJwt(token), sub: '999' });

      expectInvalidToken(await getOrdersWith(app, `${header}.${forgedPayload}.${signature}`));
    });

    it('rejects a token signed with a different secret', async () => {
      const { app, token } = await createTestContext();
      const claims = decodeJwt(token);
      const forged = await new SignJWT(claims)
        .setProtectedHeader({ alg: 'HS256' })
        .sign(new TextEncoder().encode('another-secret-that-is-also-32-characters-long'));

      expectInvalidToken(await getOrdersWith(app, forged));
    });

    it('rejects an unsigned token (alg "none")', async () => {
      const { app, token } = await createTestContext();
      const unsigned = `${base64url({ alg: 'none', typ: 'JWT' })}.${base64url(decodeJwt(token))}.`;

      expectInvalidToken(await getOrdersWith(app, unsigned));
    });

    it('rejects a correctly signed token meant for another audience', async () => {
      const { app, token } = await createTestContext();
      const foreign = await new SignJWT({ ...decodeJwt(token), aud: 'some-other-app' })
        .setProtectedHeader({ alg: 'HS256' })
        .sign(new TextEncoder().encode(TEST_JWT_SECRET));

      expectInvalidToken(await getOrdersWith(app, foreign));
    });

    it('rejects a token for a user that no longer exists', async () => {
      const { app, db, token } = await createTestContext();
      await db.run('DELETE FROM users');

      expectInvalidToken(await getOrdersWith(app, token));
    });

    it.each(['', 'not-a-jwt', 'a.b.c'])('rejects the malformed token %j', async (malformed) => {
      const { app } = await createTestContext();

      const res = await request(app).get('/api/orders').set('Authorization', `Bearer ${malformed}`);

      expect(res.status).toBe(401);
      expect(['AUTH_REQUIRED', 'INVALID_TOKEN']).toContain(res.body.error.code);
    });
  });
});
