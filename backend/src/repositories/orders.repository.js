import { toStatusFilterList } from '../domain/statusTransitions.js';

/** Columns `update` may write; anything else in `fields` is ignored. */
const UPDATABLE_COLUMNS = Object.freeze([
  'status',
  'started_at',
  'completed_at',
  'product_name',
  'sku',
  'quantity',
  'completed_quantity',
  'workstation',
  'priority_tier',
  'due_date',
  'notes',
]);

/** PostgreSQL advisory lock held while a new order number is chosen. Any constant works. */
const ORDER_NUMBER_LOCK_KEY = 72160002;

/** Escapes LIKE wildcards so search text is matched literally (paired with ESCAPE '\'). */
function escapeLikePattern(value) {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

/** The WHERE clause and parameters for the list filters (status, tier, workstation, search). */
function buildOrderFilterClause(filters = {}) {
  const clauses = [];
  const params = [];

  const statuses = toStatusFilterList(filters.status);
  if (statuses.length > 0) {
    clauses.push(`status IN (${statuses.map(() => '?').join(', ')})`);
    params.push(...statuses);
  }

  if (filters.priority_tier && filters.priority_tier !== 'all') {
    clauses.push('priority_tier = ?');
    params.push(filters.priority_tier);
  }

  if (filters.workstation) {
    clauses.push('LOWER(workstation) = LOWER(?)');
    params.push(filters.workstation);
  }

  if (filters.search) {
    clauses.push(
      "(LOWER(order_number) LIKE LOWER(?) ESCAPE '\\' OR LOWER(product_name) LIKE LOWER(?) ESCAPE '\\' OR LOWER(sku) LIKE LOWER(?) ESCAPE '\\' OR LOWER(workstation) LIKE LOWER(?) ESCAPE '\\')",
    );
    const pattern = `%${escapeLikePattern(filters.search)}%`;
    params.push(pattern, pattern, pattern, pattern);
  }

  return { whereClause: clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '', params };
}

/**
 * Data access for production_orders, on a SQL client or a transaction (see
 * src/config/database.js). The same SQL runs on SQLite and PostgreSQL.
 *
 * @param {import('../config/database.js').SqlClient} db
 */
export function createOrdersRepository(db) {
  async function findAll(filters = {}) {
    const { whereClause, params } = buildOrderFilterClause(filters);
    return db.all(`SELECT * FROM production_orders ${whereClause} ORDER BY id ASC`, params);
  }

  /**
   * `forUpdate` locks the row until the transaction ends, so a concurrent request cannot
   * change it between this read and the write that follows. Only PostgreSQL needs the lock:
   * SQLite transactions already run one at a time (see src/db/sqliteClient.js).
   */
  async function findById(id, { forUpdate = false } = {}) {
    const lockClause = forUpdate && db.dialect === 'postgres' ? ' FOR UPDATE' : '';
    return db.get(`SELECT * FROM production_orders WHERE id = ?${lockClause}`, [id]);
  }

  // Order numbers are stored uppercase (validation and the service normalize them),
  // so an exact match can use the UNIQUE index instead of scanning the table.
  async function findByOrderNumber(orderNumber) {
    return db.get('SELECT * FROM production_orders WHERE order_number = ?', [orderNumber]);
  }

  async function getNextSequenceHint() {
    const row = await db.get('SELECT COALESCE(MAX(id), 0) AS max_id FROM production_orders');
    return Number(row.max_id) + 1;
  }

  /**
   * Makes concurrent creations pick order numbers one at a time until the transaction ends,
   * so two requests never choose the same generated number. As with `findById`, only
   * PostgreSQL needs it.
   */
  async function lockOrderNumbers() {
    if (db.dialect === 'postgres') {
      await db.exec(`SELECT pg_advisory_xact_lock(${ORDER_NUMBER_LOCK_KEY})`);
    }
  }

  async function create(orderData) {
    const nowIso = orderData.created_at ?? new Date().toISOString();
    return db.get(
      `INSERT INTO production_orders (
        order_number, product_name, sku, quantity, completed_quantity, workstation, priority_tier,
        status, due_date, notes, started_at, completed_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      RETURNING *`,
      [
        orderData.order_number,
        orderData.product_name,
        orderData.sku,
        orderData.quantity,
        orderData.completed_quantity ?? 0,
        orderData.workstation,
        orderData.priority_tier,
        orderData.status ?? 'pending',
        orderData.due_date,
        orderData.notes ?? '',
        orderData.started_at ?? null,
        orderData.completed_at ?? null,
        nowIso,
        nowIso,
      ],
    );
  }

  /**
   * Writes the given columns of one order in a single UPDATE, so a status change and
   * field edits sent together are applied together. Returns the updated row.
   */
  async function update(id, fields, updatedAt = new Date().toISOString()) {
    const assignments = [];
    const values = [];

    for (const column of UPDATABLE_COLUMNS) {
      if (Object.hasOwn(fields, column) && fields[column] !== undefined) {
        assignments.push(`${column} = ?`);
        values.push(fields[column]);
      }
    }

    if (assignments.length === 0) {
      return findById(id);
    }

    assignments.push('updated_at = ?');
    values.push(updatedAt, id);

    return db.get(`UPDATE production_orders SET ${assignments.join(', ')} WHERE id = ? RETURNING *`, values);
  }

  async function remove(id) {
    const { changes } = await db.run('DELETE FROM production_orders WHERE id = ?', [id]);
    return changes > 0;
  }

  return {
    findAll,
    findById,
    findByOrderNumber,
    getNextSequenceHint,
    lockOrderNumbers,
    create,
    update,
    remove,
  };
}
