import bcrypt from 'bcryptjs';
import { SignJWT, errors as joseErrors, jwtVerify } from 'jose';
import { UnauthorizedError } from '../middleware/errorHandler.js';

export const TOKEN_ISSUER = 'production-order-dashboard-api';
export const TOKEN_AUDIENCE = 'production-order-dashboard';
const SIGNING_ALGORITHM = 'HS256';
/** Hashed once and compared against for unknown usernames, so they take as long as wrong passwords. */
const TIMING_DUMMY_PASSWORD = 'timing-equalizer-not-a-real-password';

function invalidCredentials() {
  return new UnauthorizedError('Incorrect username or password.', 'INVALID_CREDENTIALS');
}

function invalidToken() {
  return new UnauthorizedError('Your session is not valid. Please sign in again.', 'INVALID_TOKEN');
}

function expiredToken() {
  return new UnauthorizedError('Your session has expired. Please sign in again.', 'TOKEN_EXPIRED');
}

/**
 * Sign-in and token checks. Tokens are HS256 JWTs carrying only the user id (`sub`),
 * issuer, audience, issue time and expiry; nothing secret goes into them.
 *
 * @param {{
 *   usersRepository: ReturnType<typeof import('../repositories/users.repository.js').createUsersRepository>,
 *   jwtSecret: string, tokenTtlSeconds: number, bcryptRounds: number, nowFn?: () => Date
 * }} options
 */
export function createAuthService({ usersRepository, jwtSecret, tokenTtlSeconds, bcryptRounds, nowFn = () => new Date() }) {
  if (!jwtSecret) {
    throw new Error('createAuthService requires a jwtSecret.');
  }
  const signingKey = new TextEncoder().encode(jwtSecret);
  // Started now rather than on the first unknown username, so that attempt costs one bcrypt
  // comparison like any wrong password, instead of a hash plus a comparison.
  const dummyHashPromise = bcrypt.hash(TIMING_DUMMY_PASSWORD, bcryptRounds);
  // Not a swallow: login still awaits dummyHashPromise and sees any failure. This only stops
  // a failure before the first login from being reported as an unhandled rejection.
  dummyHashPromise.catch(() => {});

  function getDummyHash() {
    return dummyHashPromise;
  }

  async function issueToken(user) {
    const issuedAtSeconds = Math.floor(nowFn().getTime() / 1000);
    const expiresAtSeconds = issuedAtSeconds + tokenTtlSeconds;

    const token = await new SignJWT({})
      .setProtectedHeader({ alg: SIGNING_ALGORITHM, typ: 'JWT' })
      .setSubject(String(user.id))
      .setIssuer(TOKEN_ISSUER)
      .setAudience(TOKEN_AUDIENCE)
      .setIssuedAt(issuedAtSeconds)
      .setExpirationTime(expiresAtSeconds)
      .sign(signingKey);

    return {
      token,
      token_type: 'Bearer',
      expires_at: new Date(expiresAtSeconds * 1000).toISOString(),
      user: { username: user.username },
    };
  }

  /** @returns {Promise<{ token: string, token_type: 'Bearer', expires_at: string, user: { username: string } }>} */
  async function login({ username, password }) {
    const user = await usersRepository.findByUsername(username);
    const hashToCheck = user ? user.password_hash : await getDummyHash();
    const passwordMatches = await bcrypt.compare(password, hashToCheck);

    if (!user || !passwordMatches) {
      throw invalidCredentials();
    }
    return issueToken(user);
  }

  /**
   * Checks the signature, algorithm, issuer, audience and expiry, then that the account
   * still exists. Throws UnauthorizedError (INVALID_TOKEN or TOKEN_EXPIRED) otherwise.
   *
   * @returns {Promise<{ id: number, username: string }>}
   */
  async function verifyToken(token) {
    let payload;
    try {
      ({ payload } = await jwtVerify(token, signingKey, {
        algorithms: [SIGNING_ALGORITHM],
        issuer: TOKEN_ISSUER,
        audience: TOKEN_AUDIENCE,
        currentDate: nowFn(),
        requiredClaims: ['sub', 'iat', 'exp'],
      }));
    } catch (error) {
      throw error instanceof joseErrors.JWTExpired ? expiredToken() : invalidToken();
    }

    const userId = Number(payload.sub);
    const user = Number.isSafeInteger(userId) && userId > 0 ? await usersRepository.findById(userId) : null;
    if (!user) {
      throw invalidToken();
    }
    return { id: user.id, username: user.username };
  }

  /**
   * Makes sure the account from the environment exists with the given password: creates it,
   * re-hashes it when the password changed, or leaves it alone.
   *
   * @returns {Promise<'created' | 'updated' | 'unchanged'>}
   */
  async function ensureUser({ username, password }) {
    const existing = await usersRepository.findByUsername(username);
    if (!existing) {
      await usersRepository.create({ username, passwordHash: await bcrypt.hash(password, bcryptRounds) });
      return 'created';
    }
    if (await bcrypt.compare(password, existing.password_hash)) {
      return 'unchanged';
    }
    await usersRepository.updatePasswordHash(
      existing.id,
      await bcrypt.hash(password, bcryptRounds),
      nowFn().toISOString(),
    );
    return 'updated';
  }

  /** @returns {Promise<boolean>} */
  async function hasUsers() {
    return (await usersRepository.count()) > 0;
  }

  return { login, verifyToken, ensureUser, hasUsers };
}
