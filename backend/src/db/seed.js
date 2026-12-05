import 'dotenv/config';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { openDatabase } from '../config/database.js';

export const MAX_BULK_ORDERS = 100_000;
/** Rows per INSERT: 500 x 11 columns stays far below both databases' parameter limits. */
const INSERT_BATCH_SIZE = 500;
const SEED_COLUMNS = Object.freeze([
  'order_number',
  'product_name',
  'sku',
  'quantity',
  'workstation',
  'priority_tier',
  'status',
  'due_date',
  'notes',
  'started_at',
  'completed_at',
  'completed_quantity',
]);

/** Share of the planned units already made by the sample orders that are running. */
const SAMPLE_PROGRESS_PERCENTS = Object.freeze([35, 60, 80]);

/**
 * Gives sample orders believable progress: finished runs made every unit, running ones
 * part of them, paused ones a quarter, and orders not started none.
 */
function withSampleProgress(orders) {
  return orders.map((order, index) => {
    let completedQuantity = 0;
    if (order.status === 'completed') {
      completedQuantity = order.quantity;
    } else if (order.status === 'in_progress') {
      const percent = SAMPLE_PROGRESS_PERCENTS[index % SAMPLE_PROGRESS_PERCENTS.length];
      completedQuantity = Math.floor((order.quantity * percent) / 100);
    } else if (order.status === 'on_hold') {
      completedQuantity = Math.floor(order.quantity / 4);
    }
    return { ...order, completed_quantity: completedQuantity };
  });
}

function isoDateOffset(daysFromToday, baseDate = new Date()) {
  const d = new Date(Date.UTC(
    baseDate.getUTCFullYear(),
    baseDate.getUTCMonth(),
    baseDate.getUTCDate() + daysFromToday,
  ));
  return d.toISOString().slice(0, 10);
}

function isoTimestampOffset(hoursFromNow, baseDate = new Date()) {
  return new Date(baseDate.getTime() + hoursFromNow * 3_600_000).toISOString();
}

export function buildSeedOrders(referenceDate = new Date()) {
  return withSampleProgress([
    {
      order_number: 'PO-2026-1001',
      product_name: 'CNC Aluminum Motor Housing',
      sku: 'SKU-CNC-401',
      quantity: 120,
      workstation: 'Line A - 5-Axis CNC',
      priority_tier: 'urgent',
      status: 'in_progress',
      due_date: isoDateOffset(-1, referenceDate),
      notes: 'Expedite anodized batch; QA sample pulled every 25 units.',
      started_at: isoTimestampOffset(-18, referenceDate),
      completed_at: null,
    },
    {
      order_number: 'PO-2026-1002',
      product_name: 'Precision Servo Drive Shaft',
      sku: 'SKU-TRN-218',
      quantity: 250,
      workstation: 'Line B - Swiss Lathe',
      priority_tier: 'high',
      status: 'pending',
      due_date: isoDateOffset(0, referenceDate),
      notes: 'Requires concentricity tolerance check <= 0.01mm.',
      started_at: null,
      completed_at: null,
    },
    {
      order_number: 'PO-2026-1003',
      product_name: 'Industrial PCB Control Carrier',
      sku: 'SKU-SMT-880',
      quantity: 500,
      workstation: 'SMT Line 1',
      priority_tier: 'urgent',
      status: 'pending',
      due_date: isoDateOffset(1, referenceDate),
      notes: 'Lead-free reflow profile B; ESD trays prepared.',
      started_at: null,
      completed_at: null,
    },
    {
      order_number: 'PO-2026-1004',
      product_name: 'Hydraulic Manifold Block',
      sku: 'SKU-HYD-115',
      quantity: 45,
      workstation: 'Line A - 5-Axis CNC',
      priority_tier: 'high',
      status: 'on_hold',
      due_date: isoDateOffset(2, referenceDate),
      notes: 'Awaiting calibrated pressure test fixture from metrology.',
      started_at: isoTimestampOffset(-26, referenceDate),
      completed_at: null,
    },
    {
      order_number: 'PO-2026-1005',
      product_name: 'Stainless Gearbox Flange',
      sku: 'SKU-MLD-309',
      quantity: 180,
      workstation: 'Assembly Bay 2',
      priority_tier: 'normal',
      status: 'in_progress',
      due_date: isoDateOffset(3, referenceDate),
      notes: 'Deburring and laser serial marking active.',
      started_at: isoTimestampOffset(-6, referenceDate),
      completed_at: null,
    },
    {
      order_number: 'PO-2026-1006',
      product_name: 'Optical Sensor Bracket Kit',
      sku: 'SKU-ASM-512',
      quantity: 80,
      workstation: 'Assembly Bay 1',
      priority_tier: 'normal',
      status: 'pending',
      due_date: isoDateOffset(5, referenceDate),
      notes: 'Include M3 stainless fastener kit per unit.',
      started_at: null,
      completed_at: null,
    },
    {
      order_number: 'PO-2026-1007',
      product_name: 'Powder-Coated Enclosure Lid',
      sku: 'SKU-FIN-094',
      quantity: 300,
      workstation: 'Finishing Cell 3',
      priority_tier: 'low',
      status: 'pending',
      due_date: isoDateOffset(10, referenceDate),
      notes: 'RAL 7035 matte texture coat.',
      started_at: null,
      completed_at: null,
    },
    {
      order_number: 'PO-2026-1008',
      product_name: 'Thermal Copper Heat Spreader',
      sku: 'SKU-THM-607',
      quantity: 150,
      workstation: 'Line C - Stamping',
      priority_tier: 'high',
      status: 'completed',
      due_date: isoDateOffset(-2, referenceDate),
      notes: 'Final inspection signed off; moved to finished goods.',
      started_at: isoTimestampOffset(-48, referenceDate),
      completed_at: isoTimestampOffset(-12, referenceDate),
    },
    {
      order_number: 'PO-2026-1009',
      product_name: 'Legacy Valve Retainer Clip',
      sku: 'SKU-VLV-042',
      quantity: 60,
      workstation: 'Line C - Stamping',
      priority_tier: 'low',
      status: 'cancelled',
      due_date: isoDateOffset(4, referenceDate),
      notes: 'Superseded by Rev-C engineering change order.',
      started_at: null,
      completed_at: null,
    },
  ]);
}

const BULK_PRODUCTS = Object.freeze([
  { name: 'CNC Aluminum Motor Housing', skuPrefix: 'CNC' },
  { name: 'Precision Servo Drive Shaft', skuPrefix: 'TRN' },
  { name: 'Industrial PCB Control Carrier', skuPrefix: 'SMT' },
  { name: 'Hydraulic Manifold Block', skuPrefix: 'HYD' },
  { name: 'Stainless Gearbox Flange', skuPrefix: 'MLD' },
  { name: 'Optical Sensor Bracket Kit', skuPrefix: 'ASM' },
  { name: 'Powder-Coated Enclosure Lid', skuPrefix: 'FIN' },
  { name: 'Thermal Copper Heat Spreader', skuPrefix: 'THM' },
]);

const BULK_WORKSTATIONS = Object.freeze([
  'Line A - 5-Axis CNC',
  'Line B - Swiss Lathe',
  'Line C - Stamping',
  'SMT Line 1',
  'Assembly Bay 1',
  'Assembly Bay 2',
  'Finishing Cell 3',
]);

// Weighted cycles so the board looks like a real queue: mostly normal/pending work.
const BULK_TIERS = Object.freeze(['normal', 'high', 'low', 'urgent', 'normal']);
const BULK_STATUSES = Object.freeze([
  'pending',
  'in_progress',
  'pending',
  'on_hold',
  'completed',
  'pending',
  'in_progress',
  'cancelled',
  'completed',
]);

const STARTED_STATUSES = new Set(['in_progress', 'on_hold', 'completed']);

/**
 * Builds `count` deterministic synthetic orders for load and pagination testing.
 * Due dates range from 10 days overdue to 34 days out; lifecycle timestamps match the status.
 *
 * @param {number} count
 * @param {Date} [referenceDate]
 */
export function buildBulkOrders(count, referenceDate = new Date()) {
  return withSampleProgress(Array.from({ length: count }, (_, index) => {
    const product = BULK_PRODUCTS[index % BULK_PRODUCTS.length];
    const status = BULK_STATUSES[index % BULK_STATUSES.length];

    return {
      order_number: `PO-BULK-${String(index + 1).padStart(6, '0')}`,
      product_name: product.name,
      sku: `SKU-${product.skuPrefix}-${100 + (index % 900)}`,
      quantity: 10 + ((index * 37) % 990),
      workstation: BULK_WORKSTATIONS[index % BULK_WORKSTATIONS.length],
      priority_tier: BULK_TIERS[index % BULK_TIERS.length],
      status,
      due_date: isoDateOffset(((index * 13) % 45) - 10, referenceDate),
      notes: index % 4 === 0 ? 'Synthetic load-test order.' : '',
      started_at: STARTED_STATUSES.has(status)
        ? isoTimestampOffset(-(24 + (index % 72)), referenceDate)
        : null,
      completed_at: status === 'completed' ? isoTimestampOffset(-(index % 24), referenceDate) : null,
    };
  }));
}

/** Inserts `rows`, skipping any whose order number already exists; returns how many were inserted. */
async function insertOrderBatch(tx, rows) {
  const rowPlaceholders = `(${SEED_COLUMNS.map(() => '?').join(', ')})`;
  const { changes } = await tx.run(
    `INSERT INTO production_orders (${SEED_COLUMNS.join(', ')})
     VALUES ${rows.map(() => rowPlaceholders).join(', ')}
     ON CONFLICT (order_number) DO NOTHING`,
    rows.flatMap((row) => SEED_COLUMNS.map((column) => row[column])),
  );
  return changes;
}

/**
 * Inserts the sample orders (or `count` synthetic orders) in one transaction.
 * Skips when orders already exist unless `reset` is set; a reset is part of the same
 * transaction, so a failed seed never leaves the table empty.
 *
 * @param {import('../config/database.js').SqlClient} db
 * @param {{ reset?: boolean, referenceDate?: Date, count?: number }} [options]
 * @returns {Promise<{ inserted: number, skipped: boolean }>}
 */
export async function seedOrders(db, { reset = false, referenceDate = new Date(), count } = {}) {
  return db.transaction(async (tx) => {
    const countRow = await tx.get('SELECT COUNT(*) AS count FROM production_orders');
    if (!reset && Number(countRow.count) > 0) {
      return { inserted: 0, skipped: true };
    }
    if (reset) {
      await tx.run('DELETE FROM production_orders');
    }

    const rows =
      count === undefined ? buildSeedOrders(referenceDate) : buildBulkOrders(count, referenceDate);
    let inserted = 0;
    for (let start = 0; start < rows.length; start += INSERT_BATCH_SIZE) {
      inserted += await insertOrderBatch(tx, rows.slice(start, start + INSERT_BATCH_SIZE));
    }
    // Each new sample order starts its history with a "created" entry at its creation time.
    await tx.run(
      `INSERT INTO order_activity (order_id, event_type, actor, details, created_at)
       SELECT id, 'created', 'system', '{"source":"sample data"}', created_at FROM production_orders
       WHERE NOT EXISTS (SELECT 1 FROM order_activity WHERE order_activity.order_id = production_orders.id)
       ORDER BY id`,
    );
    return { inserted, skipped: false };
  });
}

/**
 * Parses the seed CLI flags `--reset` and `--bulk=<count>`.
 *
 * @param {string[]} argv
 * @returns {{ reset: boolean, count: number | undefined }}
 */
export function parseSeedArgs(argv) {
  const { values } = parseArgs({
    args: argv,
    options: {
      reset: { type: 'boolean', default: false },
      bulk: { type: 'string' },
    },
    strict: true,
    allowPositionals: false,
  });

  if (values.bulk === undefined) {
    return { reset: values.reset, count: undefined };
  }

  const count = Number(values.bulk);
  if (!/^\d+$/.test(values.bulk) || count < 1 || count > MAX_BULK_ORDERS) {
    throw new Error(`--bulk must be a whole number from 1 to ${MAX_BULK_ORDERS}.`);
  }

  return { reset: values.reset, count };
}

/** Seeds the database the API uses: PostgreSQL when DATABASE_URL is set, otherwise SQLite at DB_PATH. */
async function runCli() {
  let options;
  try {
    options = parseSeedArgs(process.argv.slice(2));
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
    return;
  }

  const db = await openDatabase({
    databaseUrl: process.env.DATABASE_URL?.trim() || null,
    dbPath: process.env.DB_PATH,
  });
  try {
    const result = await seedOrders(db, options);
    if (result.skipped) {
      console.log('Database already contains orders; skipping seed (pass --reset to reseed).');
    } else {
      console.log(`Seeded ${result.inserted} production orders.`);
    }
  } finally {
    await db.close();
  }
}

const isDirectExecution =
  process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (isDirectExecution) {
  runCli().catch((err) => {
    console.error(`Seeding failed: ${err.message}`);
    process.exitCode = 1;
  });
}
