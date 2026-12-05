import pg from 'pg';

/** Fail fast at startup when the database cannot be reached, instead of hanging. */
const CONNECT_TIMEOUT_MS = 10_000;
const POOL_SIZE = 10;

/**
 * Rewrites the `?` placeholders the repositories use as PostgreSQL's `$1, $2, …`.
 * Question marks inside single-quoted text are left alone ('' is an escaped quote,
 * which toggles twice and so stays inside the text).
 *
 * @param {string} sql
 * @returns {string}
 */
export function toPostgresPlaceholders(sql) {
  let placeholderCount = 0;
  let insideText = false;
  let converted = '';
  for (const char of sql) {
    if (char === "'") {
      insideText = !insideText;
    }
    if (char === '?' && !insideText) {
      placeholderCount += 1;
      converted += `$${placeholderCount}`;
    } else {
      converted += char;
    }
  }
  return converted;
}

/** @param {{ query: Function, exec: Function }} target a pool, connection or transaction */
function createStatements(target) {
  return {
    dialect: 'postgres',
    async all(sql, params = []) {
      return (await target.query(toPostgresPlaceholders(sql), params)).rows;
    },
    async get(sql, params = []) {
      return (await target.query(toPostgresPlaceholders(sql), params)).rows[0] ?? null;
    },
    async run(sql, params = []) {
      const result = await target.query(toPostgresPlaceholders(sql), params);
      return { changes: result.rowCount };
    },
    async exec(sql) {
      await target.exec(sql);
    },
  };
}

/**
 * The SQL client interface for PostgreSQL (see SqlClient in src/config/database.js), over a driver:
 * `pgPoolDriver` in production, `pgliteDriver` in the tests.
 *
 * @param {{
 *   query: (text: string, params: unknown[]) => Promise<{ rows: object[], rowCount: number }>,
 *   exec: (sql: string) => Promise<unknown>,
 *   transaction: (callback: (tx: object) => Promise<unknown>) => Promise<unknown>,
 *   close: () => Promise<void>,
 * }} driver
 */
export function createPostgresClient(driver) {
  return {
    ...createStatements(driver),
    transaction: (callback) =>
      driver.transaction((txDriver) => {
        const tx = { ...createStatements(txDriver), transaction: (inner) => inner(tx) };
        return callback(tx);
      }),
    close: () => driver.close(),
  };
}

function normalizePgResult(result) {
  return { rows: result.rows, rowCount: result.rowCount ?? 0 };
}

/**
 * Driver for node-postgres. Statements share the pool; a transaction checks out one
 * connection and runs every statement on it, as PostgreSQL scopes transactions to a connection.
 *
 * @param {pg.Pool} pool
 */
export function pgPoolDriver(pool) {
  return {
    query: async (text, params) => normalizePgResult(await pool.query(text, params)),
    exec: (sql) => pool.query(sql),
    async transaction(callback) {
      const connection = await pool.connect();
      let rollbackError;
      try {
        await connection.query('BEGIN');
        const result = await callback({
          query: async (text, params) => normalizePgResult(await connection.query(text, params)),
          exec: (sql) => connection.query(sql),
        });
        await connection.query('COMMIT');
        return result;
      } catch (error) {
        try {
          await connection.query('ROLLBACK');
        } catch (failure) {
          rollbackError = failure;
        }
        throw error;
      } finally {
        // A connection whose rollback failed may be unusable: passing the error destroys it
        // instead of returning it to the pool.
        connection.release(rollbackError);
      }
    },
    close: () => pool.end(),
  };
}

/**
 * Driver for PGlite (PostgreSQL in WebAssembly), used by the tests. PGlite runs one
 * statement at a time and holds other callers back while a transaction is open.
 *
 * @param {import('@electric-sql/pglite').PGlite} pglite
 * @param {{ closeDriver?: boolean }} [options] `closeDriver: false` keeps a shared instance open
 */
export function pgliteDriver(pglite, { closeDriver = true } = {}) {
  const wrap = (target) => ({
    query: async (text, params) => {
      const result = await target.query(text, params);
      return { rows: result.rows, rowCount: result.rowCount ?? result.affectedRows ?? 0 };
    },
    exec: (sql) => target.exec(sql),
  });

  return {
    ...wrap(pglite),
    transaction: (callback) => pglite.transaction((tx) => callback(wrap(tx))),
    close: async () => {
      if (closeDriver) {
        await pglite.close();
      }
    },
  };
}

/**
 * Connects to the PostgreSQL server at `connectionString` (DATABASE_URL) and checks the
 * connection before returning, so a wrong URL stops the API at startup.
 *
 * @param {string} connectionString
 */
export async function openPostgresClient(connectionString) {
  const pool = new pg.Pool({
    connectionString,
    max: POOL_SIZE,
    connectionTimeoutMillis: CONNECT_TIMEOUT_MS,
  });
  // An idle connection can drop (database restart, network blip). pg removes it from the
  // pool; without a listener the error would crash the process.
  pool.on('error', (error) => {
    console.error('[database] An idle PostgreSQL connection failed and was discarded:', error.message);
  });

  try {
    await pool.query('SELECT 1');
  } catch (error) {
    await pool.end();
    throw error;
  }
  return createPostgresClient(pgPoolDriver(pool));
}
