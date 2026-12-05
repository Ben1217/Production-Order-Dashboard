import { describe, expect, it } from 'vitest';
import { ConfigError, loadConfig } from '../src/config/env.js';

const SECRET = 'a-test-signing-secret-that-is-long-enough-1234';

/** A valid development environment; each test overrides what it checks. */
function devEnv(overrides = {}) {
  return { JWT_SECRET: SECRET, ...overrides };
}

function configErrorFor(env) {
  try {
    loadConfig(env);
  } catch (error) {
    return error;
  }
  throw new Error('Expected loadConfig to throw.');
}

describe('loadConfig', () => {
  it('applies defaults when only JWT_SECRET is set', () => {
    const config = loadConfig(devEnv());

    expect(config).toEqual({
      port: 3001,
      dbPath: './data/production-orders.db',
      databaseUrl: null,
      seedOnEmpty: true,
      corsOrigins: ['http://localhost:5173'],
      trustProxy: false,
      auth: {
        jwtSecret: SECRET,
        tokenTtlSeconds: 8 * 60 * 60,
        bcryptRounds: 12,
        bootstrapUser: null,
      },
    });
  });

  it('reads every setting from the environment', () => {
    const config = loadConfig(
      devEnv({
        PORT: '8080',
        DB_PATH: '/var/data/orders.db',
        DATABASE_URL: 'postgresql://orders:secret@db.internal:5432/orders',
        SEED_ON_EMPTY: 'false',
        CORS_ORIGIN: 'https://orders.example.com, https://preview.example.com/',
        TRUST_PROXY: '1',
        JWT_TTL_MINUTES: '60',
        AUTH_USERNAME: 'planner',
        AUTH_PASSWORD: 'a-strong-password',
      }),
    );

    expect(config).toMatchObject({
      port: 8080,
      dbPath: '/var/data/orders.db',
      databaseUrl: 'postgresql://orders:secret@db.internal:5432/orders',
      seedOnEmpty: false,
      corsOrigins: ['https://orders.example.com', 'https://preview.example.com'],
      trustProxy: 1,
      auth: {
        tokenTtlSeconds: 3600,
        bootstrapUser: { username: 'planner', password: 'a-strong-password' },
      },
    });
  });

  it('reports every problem at once instead of stopping at the first', () => {
    const error = configErrorFor({ PORT: 'abc', CORS_ORIGIN: 'not a url', AUTH_USERNAME: 'planner' });

    expect(error).toBeInstanceOf(ConfigError);
    expect(error.problems).toEqual([
      'PORT must be a whole number from 1 to 65535.',
      'CORS_ORIGIN must be a comma-separated list of origins such as https://app.example.com.',
      'JWT_SECRET is required. Set it to a random string of at least 32 characters.',
      'AUTH_USERNAME and AUTH_PASSWORD must be set together.',
    ]);
    expect(error.message).toContain('JWT_SECRET is required');
  });

  it('rejects a JWT_SECRET shorter than 32 characters', () => {
    expect(configErrorFor({ JWT_SECRET: 'too-short' }).problems).toEqual([
      'JWT_SECRET must be at least 32 characters long.',
    ]);
  });

  it('refuses the example secret and password in production but allows them locally', () => {
    const exampleValues = {
      JWT_SECRET: 'change-me-local-dev-secret-at-least-32-characters',
      AUTH_USERNAME: 'planner',
      AUTH_PASSWORD: 'change-me-local-demo',
    };

    expect(() => loadConfig(exampleValues)).not.toThrow();
    expect(configErrorFor({ ...exampleValues, NODE_ENV: 'production' }).problems).toEqual([
      'JWT_SECRET still contains the example value "change-me". Generate a new secret for production.',
      'AUTH_PASSWORD still contains the example value "change-me". Choose a new password for production.',
    ]);
  });

  it.each([
    ['short', 'AUTH_PASSWORD must be at least 8 characters long.'],
    ['é'.repeat(40), 'AUTH_PASSWORD must be at most 72 bytes (bcrypt ignores anything longer).'],
  ])('rejects the password %j', (password, problem) => {
    expect(configErrorFor(devEnv({ AUTH_USERNAME: 'planner', AUTH_PASSWORD: password })).problems).toEqual([
      problem,
    ]);
  });

  it('rejects a username with spaces or symbols', () => {
    expect(configErrorFor(devEnv({ AUTH_USERNAME: 'plan ner', AUTH_PASSWORD: 'long-enough' })).problems).toEqual([
      'AUTH_USERNAME must be 3-64 characters: letters, digits, ".", "_", "-" or "@".',
    ]);
  });

  it.each([
    ['', false],
    ['false', false],
    ['0', false],
    ['2', 2],
  ])('reads TRUST_PROXY=%j as %j', (value, expected) => {
    expect(loadConfig(devEnv({ TRUST_PROXY: value })).trustProxy).toBe(expected);
  });

  it('rejects TRUST_PROXY=true, which would let any client spoof its IP address', () => {
    expect(configErrorFor(devEnv({ TRUST_PROXY: 'true' })).problems).toEqual([
      'TRUST_PROXY must be the number of proxies in front of the API (for example 1), or false.',
    ]);
  });

  it.each(['mysql://orders@db/orders', 'not a url'])('rejects DATABASE_URL=%j', (value) => {
    expect(configErrorFor(devEnv({ DATABASE_URL: value })).problems).toEqual([
      'DATABASE_URL must be a PostgreSQL connection string starting with postgres:// or postgresql://.',
    ]);
  });

  it('treats an empty DATABASE_URL as unset, so the API uses SQLite', () => {
    expect(loadConfig(devEnv({ DATABASE_URL: '  ' })).databaseUrl).toBeNull();
  });

  it.each(['4', '1441', 'eight hours'])('rejects JWT_TTL_MINUTES=%j', (value) => {
    expect(configErrorFor(devEnv({ JWT_TTL_MINUTES: value })).problems).toEqual([
      'JWT_TTL_MINUTES must be a whole number from 5 to 1440.',
    ]);
  });
});
