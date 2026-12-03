import bcrypt from 'bcryptjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDatabase } from '../src/config/database.js';
import { createUsersRepository } from '../src/repositories/users.repository.js';
import { createAuthService } from '../src/services/auth.service.js';
import { createTestAuthService } from './helpers/testApp.js';

describe('auth service: startup account', () => {
  let db;
  let authService;

  beforeEach(() => {
    db = createDatabase(':memory:');
    authService = createTestAuthService(db);
  });

  function storedHash() {
    return db.prepare('SELECT password_hash FROM users').get().password_hash;
  }

  it('creates the account and stores only a bcrypt hash of the password', async () => {
    expect(authService.hasUsers()).toBe(false);

    const result = await authService.ensureUser({ username: 'planner', password: 'first-password' });

    expect(result).toBe('created');
    expect(authService.hasUsers()).toBe(true);
    expect(storedHash()).toMatch(/^\$2[aby]\$\d{2}\$/);
    expect(storedHash()).not.toContain('first-password');
  });

  it('leaves the account alone when restarted with the same password', async () => {
    await authService.ensureUser({ username: 'planner', password: 'first-password' });
    const hashBefore = storedHash();

    const result = await authService.ensureUser({ username: 'planner', password: 'first-password' });

    expect(result).toBe('unchanged');
    expect(storedHash()).toBe(hashBefore);
  });

  it('re-hashes the password when it changes, so only the new one works', async () => {
    await authService.ensureUser({ username: 'planner', password: 'first-password' });

    const result = await authService.ensureUser({ username: 'planner', password: 'second-password' });

    expect(result).toBe('updated');
    await expect(authService.login({ username: 'planner', password: 'second-password' })).resolves.toMatchObject({
      user: { username: 'planner' },
    });
    await expect(authService.login({ username: 'planner', password: 'first-password' })).rejects.toMatchObject({
      statusCode: 401,
      code: 'INVALID_CREDENTIALS',
    });
  });

  it('refuses to start without a signing secret', () => {
    expect(() =>
      createAuthService({
        usersRepository: createUsersRepository(db),
        jwtSecret: '',
        tokenTtlSeconds: 60,
        bcryptRounds: 4,
      }),
    ).toThrow('createAuthService requires a jwtSecret.');
  });
});

describe('auth service: unknown usernames', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('prepares the stand-in hash up front, so even the first unknown username costs one comparison', async () => {
    const hashSpy = vi.spyOn(bcrypt, 'hash');
    const authService = createTestAuthService(createDatabase(':memory:'));

    expect(hashSpy).toHaveBeenCalledTimes(1);

    await expect(authService.login({ username: 'nobody', password: 'any-password' })).rejects.toMatchObject({
      statusCode: 401,
      code: 'INVALID_CREDENTIALS',
    });
    await expect(authService.login({ username: 'nobody-else', password: 'any-password' })).rejects.toMatchObject({
      code: 'INVALID_CREDENTIALS',
    });
    expect(hashSpy).toHaveBeenCalledTimes(1);
  });
});
