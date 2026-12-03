import 'dotenv/config';
import { createDatabase } from './config/database.js';
import { seedOrders } from './db/seed.js';
import { createApp } from './app.js';

const PORT = Number(process.env.PORT || 3001);
const SEED_ON_EMPTY = process.env.SEED_ON_EMPTY !== 'false';

const db = createDatabase(process.env.DB_PATH);

if (SEED_ON_EMPTY) {
  const { inserted } = seedOrders(db, { reset: false });
  if (inserted > 0) {
    console.log(`Initialized empty database with ${inserted} sample production orders.`);
  }
}

const app = createApp({ db });

const server = app.listen(PORT, () => {
  console.log(`Production Order API listening on http://localhost:${PORT}`);
});

function shutdown(signal) {
  console.log(`Received ${signal}; shutting down gracefully...`);
  server.close(() => {
    db.close();
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
