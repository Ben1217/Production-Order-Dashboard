/**
 * Reads and validates every environment setting the API needs, in one place, so a
 * misconfigured deployment fails at startup with a list of what to fix instead of
 * failing later on the first request.
 */

/** Marker used by the example values in .env.example; refused in production. */
export const EXAMPLE_VALUE_MARKER = 'change-me';

const MIN_JWT_SECRET_LENGTH = 32;
const DEFAULT_TOKEN_TTL_MINUTES = 8 * 60;
const MIN_TOKEN_TTL_MINUTES = 5;
const MAX_TOKEN_TTL_MINUTES = 24 * 60;
const MIN_PASSWORD_LENGTH = 8;
/** bcrypt only uses the first 72 bytes of a password. */
const MAX_PASSWORD_BYTES = 72;
/** About 250 ms per hash on a small server: slow for guessing, fine for one login. */
const BCRYPT_ROUNDS = 12;
const USERNAME_PATTERN = /^[A-Za-z0-9._@-]{3,64}$/;

export class ConfigError extends Error {
  constructor(problems) {
    super(`Invalid configuration:\n- ${problems.join('\n- ')}`);
    this.name = 'ConfigError';
    this.problems = problems;
  }
}

function parseWholeNumber(value, { min, max }) {
  if (!/^\d+$/.test(value)) return null;
  const number = Number(value);
  return number >= min && number <= max ? number : null;
}

function readPort(env, problems) {
  if (!env.PORT) return 3001;
  const port = parseWholeNumber(env.PORT, { min: 1, max: 65_535 });
  if (port === null) problems.push('PORT must be a whole number from 1 to 65535.');
  return port;
}

/** Accepts "https://a.example.com, https://b.example.com/" and returns bare origins. */
function readCorsOrigins(env, problems) {
  const raw = env.CORS_ORIGIN || 'http://localhost:5173';
  try {
    return raw
      .split(',')
      .map((value) => value.trim())
      .filter((value) => value !== '')
      .map((value) => new URL(value).origin);
  } catch {
    problems.push('CORS_ORIGIN must be a comma-separated list of origins such as https://app.example.com.');
    return [];
  }
}

/**
 * PostgreSQL connection string. When set, orders are stored in PostgreSQL (production on
 * Render); when unset or blank, in the SQLite file at DB_PATH (local development).
 */
function readDatabaseUrl(env, problems) {
  const raw = (env.DATABASE_URL ?? '').trim();
  if (raw === '') return null;
  if (!/^postgres(ql)?:\/\/\S+$/.test(raw)) {
    problems.push('DATABASE_URL must be a PostgreSQL connection string starting with postgres:// or postgresql://.');
    return null;
  }
  return raw;
}

/** Number of reverse proxies to trust for the client IP; never `true`, which trusts any header. */
function readTrustProxy(env, problems) {
  const raw = (env.TRUST_PROXY ?? '').trim();
  if (raw === '' || raw === 'false') return false;
  const hops = parseWholeNumber(raw, { min: 0, max: 10 });
  if (hops === null) {
    problems.push('TRUST_PROXY must be the number of proxies in front of the API (for example 1), or false.');
    return false;
  }
  return hops === 0 ? false : hops;
}

function readJwtSecret(env, isProduction, problems) {
  const secret = env.JWT_SECRET ?? '';
  if (secret === '') {
    problems.push('JWT_SECRET is required. Set it to a random string of at least 32 characters.');
  } else if (secret.length < MIN_JWT_SECRET_LENGTH) {
    problems.push(`JWT_SECRET must be at least ${MIN_JWT_SECRET_LENGTH} characters long.`);
  } else if (isProduction && secret.includes(EXAMPLE_VALUE_MARKER)) {
    problems.push(
      `JWT_SECRET still contains the example value "${EXAMPLE_VALUE_MARKER}". Generate a new secret for production.`,
    );
  }
  return secret;
}

function readTokenTtlSeconds(env, problems) {
  if (!env.JWT_TTL_MINUTES) return DEFAULT_TOKEN_TTL_MINUTES * 60;
  const minutes = parseWholeNumber(env.JWT_TTL_MINUTES, {
    min: MIN_TOKEN_TTL_MINUTES,
    max: MAX_TOKEN_TTL_MINUTES,
  });
  if (minutes === null) {
    problems.push(
      `JWT_TTL_MINUTES must be a whole number from ${MIN_TOKEN_TTL_MINUTES} to ${MAX_TOKEN_TTL_MINUTES}.`,
    );
    return null;
  }
  return minutes * 60;
}

/**
 * The account created (or whose password is updated) at startup. Optional: without it,
 * existing accounts in the database still work.
 */
function readBootstrapUser(env, isProduction, problems) {
  const username = (env.AUTH_USERNAME ?? '').trim();
  const password = env.AUTH_PASSWORD ?? '';
  if (username === '' && password === '') return null;
  if (username === '' || password === '') {
    problems.push('AUTH_USERNAME and AUTH_PASSWORD must be set together.');
    return null;
  }

  if (!USERNAME_PATTERN.test(username)) {
    problems.push('AUTH_USERNAME must be 3-64 characters: letters, digits, ".", "_", "-" or "@".');
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    problems.push(`AUTH_PASSWORD must be at least ${MIN_PASSWORD_LENGTH} characters long.`);
  } else if (Buffer.byteLength(password, 'utf8') > MAX_PASSWORD_BYTES) {
    problems.push(`AUTH_PASSWORD must be at most ${MAX_PASSWORD_BYTES} bytes (bcrypt ignores anything longer).`);
  } else if (isProduction && password.includes(EXAMPLE_VALUE_MARKER)) {
    problems.push(
      `AUTH_PASSWORD still contains the example value "${EXAMPLE_VALUE_MARKER}". Choose a new password for production.`,
    );
  }
  return { username, password };
}

/**
 * @param {Record<string, string | undefined>} [env]
 * @returns {{
 *   port: number, dbPath: string, databaseUrl: string | null, seedOnEmpty: boolean, corsOrigins: string[],
 *   trustProxy: number | false,
 *   auth: {
 *     jwtSecret: string, tokenTtlSeconds: number, bcryptRounds: number,
 *     bootstrapUser: { username: string, password: string } | null
 *   }
 * }}
 * @throws {ConfigError} listing every invalid or missing setting
 */
export function loadConfig(env = process.env) {
  const isProduction = env.NODE_ENV === 'production';
  const problems = [];

  const config = {
    port: readPort(env, problems),
    dbPath: env.DB_PATH || './data/production-orders.db',
    databaseUrl: readDatabaseUrl(env, problems),
    seedOnEmpty: env.SEED_ON_EMPTY !== 'false',
    corsOrigins: readCorsOrigins(env, problems),
    trustProxy: readTrustProxy(env, problems),
    auth: {
      jwtSecret: readJwtSecret(env, isProduction, problems),
      tokenTtlSeconds: readTokenTtlSeconds(env, problems),
      bcryptRounds: BCRYPT_ROUNDS,
      bootstrapUser: readBootstrapUser(env, isProduction, problems),
    },
  };

  if (problems.length > 0) {
    throw new ConfigError(problems);
  }
  return config;
}
