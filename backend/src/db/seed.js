import 'dotenv/config';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createDatabase } from '../config/database.js';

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
  return [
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
  ];
}

/**
 * Inserts sample production orders idempotently.
 */
export function seedOrders(db, { reset = false, referenceDate = new Date() } = {}) {
  if (reset) {
    db.exec('DELETE FROM production_orders;');
  }

  const countRow = db.prepare('SELECT COUNT(*) AS count FROM production_orders').get();
  if (!reset && Number(countRow.count) > 0) {
    return { inserted: 0, skipped: true };
  }

  const insertStmt = db.prepare(`
    INSERT OR IGNORE INTO production_orders (
      order_number,
      product_name,
      sku,
      quantity,
      workstation,
      priority_tier,
      status,
      due_date,
      notes,
      started_at,
      completed_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const rows = buildSeedOrders(referenceDate);
  let inserted = 0;

  db.exec('BEGIN;');
  try {
    for (const row of rows) {
      const result = insertStmt.run(
        row.order_number,
        row.product_name,
        row.sku,
        row.quantity,
        row.workstation,
        row.priority_tier,
        row.status,
        row.due_date,
        row.notes,
        row.started_at,
        row.completed_at,
      );
      inserted += Number(result.changes);
    }
    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }

  return { inserted, skipped: false };
}

const isDirectExecution =
  process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (isDirectExecution) {
  const reset = process.argv.includes('--reset');
  const db = createDatabase(process.env.DB_PATH);
  try {
    const result = seedOrders(db, { reset });
    if (result.skipped) {
      console.log('Database already contains orders; skipping seed (pass --reset to reseed).');
    } else {
      console.log(`Seeded ${result.inserted} production orders.`);
    }
  } finally {
    db.close();
  }
}
