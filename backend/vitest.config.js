import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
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
