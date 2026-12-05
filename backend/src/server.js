import 'dotenv/config';
import { ConfigError, loadConfig } from './config/env.js';
import { openDatabase, resolveDbPath } from './config/database.js';
import { seedOrders } from './db/seed.js';
import { createUsersRepository } from './repositories/users.repository.js';
import { createAuthService } from './services/auth.service.js';
import { createApp } from './app.js';

function loadConfigOrExit() {
  try {
    return loadConfig();
  } catch (error) {
    if (error instanceof ConfigError) {
      console.error(`${error.message}\nSee backend/.env.example and the README's Configuration section.`);
      process.exit(1);
    }
    throw error;
  }
}

/** Opens the database and applies pending migrations, or stops the API with the reason. */
async function openDatabaseOrExit(config) {
  try {
    const db = await openDatabase({ databaseUrl: config.databaseUrl, dbPath: config.dbPath });
    // Never log DATABASE_URL itself: it contains the database password.
    console.log(
      db.dialect === 'postgres'
        ? 'Database: PostgreSQL (DATABASE_URL).'
        : `Database: SQLite file ${resolveDbPath(config.dbPath)}.`,
    );
    return db;
  } catch (error) {
    console.error(`Could not open the database: ${error.message}`);
    process.exit(1);
  }
}

/** Creates the sign-in account named in AUTH_USERNAME / AUTH_PASSWORD, or updates its password. */
async function prepareSignIn(authService, bootstrapUser) {
  if (bootstrapUser) {
    const result = await authService.ensureUser(bootstrapUser);
    console.log(`Sign-in account "${bootstrapUser.username}": ${result}.`);
  } else if (!(await authService.hasUsers())) {
    console.warn('No sign-in accounts exist, so nobody can sign in. Set AUTH_USERNAME and AUTH_PASSWORD.');
  }
}

const config = loadConfigOrExit();
const db = await openDatabaseOrExit(config);

if (config.seedOnEmpty) {
  const { inserted } = await seedOrders(db, { reset: false });
  if (inserted > 0) {
    console.log(`Initialized empty database with ${inserted} sample production orders.`);
  }
}

const authService = createAuthService({
  usersRepository: createUsersRepository(db),
  jwtSecret: config.auth.jwtSecret,
  tokenTtlSeconds: config.auth.tokenTtlSeconds,
  bcryptRounds: config.auth.bcryptRounds,
});
await prepareSignIn(authService, config.auth.bootstrapUser);

const app = createApp({
  db,
  authService,
  corsOrigins: config.corsOrigins,
  trustProxy: config.trustProxy,
});

const server = app.listen(config.port, () => {
  console.log(`Production Order API listening on http://localhost:${config.port}`);
});

function shutdown(signal) {
  console.log(`Received ${signal}; shutting down gracefully...`);
  server.close(() => {
    db.close().then(
      () => process.exit(0),
      (error) => {
        console.error('Could not close the database cleanly:', error);
        process.exit(1);
      },
    );
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
