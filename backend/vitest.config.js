import { defineConfig } from 'vitest/config';

/**
 * Test files that use a database. They run twice: against SQLite (the local default) and
 * against PostgreSQL (the production database, here PGlite running in-process), so both
 * SQL dialects are held to the same behaviour. tests/helpers/testDatabase.js reads TEST_DATABASE.
 */
const DATABASE_TESTS = ['tests/db.*.test.js', 'tests/orders.*.test.js', 'tests/auth.*.test.js', 'tests/seed.test.js'];

export default defineConfig({
  test: {
    projects: [
      { extends: true, test: { name: 'sqlite', env: { TEST_DATABASE: 'sqlite' } } },
      {
        extends: true,
        // The first test of each file also starts PGlite (1-3 s while other files run in parallel).
        test: { name: 'postgres', env: { TEST_DATABASE: 'postgres' }, include: DATABASE_TESTS, testTimeout: 20_000 },
      },
    ],
    environment: 'node',
    // node:sqlite prints an ExperimentalWarning on every import; keep test output readable.
    poolOptions: {
      forks: {
        execArgv: ['--disable-warning=ExperimentalWarning'],
      },
    },
    coverage: {
      provider: 'v8',
      include: ['src/**/*.js'],
      // Process entrypoint (port binding, signal handlers) is exercised manually, not in unit tests.
      exclude: ['src/server.js'],
      reporter: ['text', 'html'],
    },
  },
});
