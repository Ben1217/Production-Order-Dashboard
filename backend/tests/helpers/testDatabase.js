import { PGlite } from '@electric-sql/pglite';
import { openSqliteClient } from '../../src/db/sqliteClient.js';
import { createPostgresClient, pgliteDriver } from '../../src/db/postgresClient.js';
import { migrate } from '../../src/db/migrations.js';

/**
 * Which database the database-backed tests run against. vitest.config.js runs those test
 * files twice: once with TEST_DATABASE=sqlite and once with TEST_DATABASE=postgres, where
 * PostgreSQL is PGlite (real PostgreSQL compiled to WebAssembly, in this process).
 */
export const TEST_DIALECT = process.env.TEST_DATABASE === 'postgres' ? 'postgres' : 'sqlite';

let sharedPglite = null;
let currentGeneration = 0;

/** One PGlite per test file: starting it takes about a second, emptying it a few milliseconds. */
function getSharedPglite() {
  sharedPglite ??= PGlite.create();
  return sharedPglite;
}

/**
 * Every PostgreSQL test database is the same PGlite instance, emptied. A client from before
 * the latest reset would silently see another test's tables, so it fails loudly instead.
 */
function guardAgainstReuse(driver, generation) {
  const assertCurrent = () => {
    if (generation !== currentGeneration) {
      throw new Error('This PostgreSQL test database was replaced by a newer one; use one test database at a time.');
    }
  };
  return {
    query: (text, params) => {
      assertCurrent();
      return driver.query(text, params);
    },
    exec: (sql) => {
      assertCurrent();
      return driver.exec(sql);
    },
    transaction: (callback) => {
      assertCurrent();
      return driver.transaction(callback);
    },
    close: () => driver.close(),
  };
}

/** A database of the dialect under test with no tables at all. */
export async function createEmptyTestDatabase(dialect = TEST_DIALECT) {
  if (dialect === 'sqlite') {
    return openSqliteClient(':memory:');
  }
  const pglite = await getSharedPglite();
  await pglite.exec('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  currentGeneration += 1;
  // Shared by every test in the file, so closing a test's client leaves PGlite running.
  return createPostgresClient(guardAgainstReuse(pgliteDriver(pglite, { closeDriver: false }), currentGeneration));
}

/** A database of the dialect under test with every migration applied and no rows. */
export async function createTestDatabase(dialect = TEST_DIALECT) {
  const db = await createEmptyTestDatabase(dialect);
  await migrate(db);
  return db;
}
