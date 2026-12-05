/** An order's history shows at most this many entries, newest first. */
export const ACTIVITY_LIMIT = 200;

/**
 * Data access for order_activity: one row per recorded change to an order. `details` is
 * stored as JSON text and returned as an object.
 *
 * @param {import('../config/database.js').SqlClient} db
 */
export function createActivityRepository(db) {
  /**
   * @param {{
   *   orderId: number,
   *   eventType: 'created' | 'updated' | 'status_changed' | 'production_recorded',
   *   actor: string,
   *   details: object,
   *   createdAt: string,
   * }} entry
   */
  async function record({ orderId, eventType, actor, details, createdAt }) {
    await db.run(
      'INSERT INTO order_activity (order_id, event_type, actor, details, created_at) VALUES (?, ?, ?, ?, ?)',
      [orderId, eventType, actor ?? '', JSON.stringify(details ?? {}), createdAt],
    );
  }

  async function listForOrder(orderId) {
    const rows = await db.all(
      `SELECT id, order_id, event_type, actor, details, created_at FROM order_activity
       WHERE order_id = ? ORDER BY id DESC LIMIT ${ACTIVITY_LIMIT}`,
      [orderId],
    );
    return rows.map((row) => ({ ...row, details: JSON.parse(row.details) }));
  }

  return { record, listForOrder };
}
