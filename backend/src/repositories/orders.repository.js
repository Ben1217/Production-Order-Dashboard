import { toStatusFilterList } from '../domain/statusTransitions.js';

function normalizeRow(row) {
  return row ? { ...row } : null;
}

/**
 * SQLite data access layer for production_orders.
 */
export function createOrdersRepository(db) {
  function findAll(filters = {}) {
    const clauses = [];
    const params = [];

    const statuses = toStatusFilterList(filters.status);
    if (statuses.length > 0) {
      const placeholders = statuses.map(() => '?').join(', ');
      clauses.push(`status IN (${placeholders})`);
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
        '(LOWER(order_number) LIKE LOWER(?) OR LOWER(product_name) LIKE LOWER(?) OR LOWER(sku) LIKE LOWER(?) OR LOWER(workstation) LIKE LOWER(?))',
      );
      const pattern = `%${filters.search}%`;
      params.push(pattern, pattern, pattern, pattern);
    }

    const whereClause = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = db
      .prepare(`SELECT * FROM production_orders ${whereClause} ORDER BY id ASC`)
      .all(...params);

    return rows.map(normalizeRow);
  }

  function findById(id) {
    const row = db.prepare('SELECT * FROM production_orders WHERE id = ?').get(id);
    return normalizeRow(row);
  }

  function findByOrderNumber(orderNumber) {
    const row = db
      .prepare('SELECT * FROM production_orders WHERE UPPER(order_number) = UPPER(?)')
      .get(orderNumber);
    return normalizeRow(row);
  }

  function getNextSequenceHint() {
    const row = db.prepare('SELECT COALESCE(MAX(id), 0) AS max_id FROM production_orders').get();
    return Number(row.max_id) + 1;
  }

  function create(orderData) {
    const nowIso = orderData.created_at ?? new Date().toISOString();
    const stmt = db.prepare(`
      INSERT INTO production_orders (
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
        completed_at,
        created_at,
        updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const result = stmt.run(
      orderData.order_number,
      orderData.product_name,
      orderData.sku,
      orderData.quantity,
      orderData.workstation,
      orderData.priority_tier,
      orderData.status ?? 'pending',
      orderData.due_date,
      orderData.notes ?? '',
      orderData.started_at ?? null,
      orderData.completed_at ?? null,
      nowIso,
      nowIso,
    );

    return findById(Number(result.lastInsertRowid));
  }

  function update(id, fields, updatedAt = new Date().toISOString()) {
    const allowedColumns = [
      'product_name',
      'sku',
      'quantity',
      'workstation',
      'priority_tier',
      'due_date',
      'notes',
    ];

    const assignments = [];
    const values = [];

    for (const column of allowedColumns) {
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

    db.prepare(`UPDATE production_orders SET ${assignments.join(', ')} WHERE id = ?`).run(
      ...values,
    );

    return findById(id);
  }

  function updateStatus(id, { status, started_at, completed_at, updated_at }) {
    db.prepare(`
      UPDATE production_orders
      SET status = ?,
          started_at = ?,
          completed_at = ?,
          updated_at = ?
      WHERE id = ?
    `).run(status, started_at, completed_at, updated_at ?? new Date().toISOString(), id);

    return findById(id);
  }

  function remove(id) {
    const result = db.prepare('DELETE FROM production_orders WHERE id = ?').run(id);
    return Number(result.changes) > 0;
  }

  return {
    findAll,
    findById,
    findByOrderNumber,
    getNextSequenceHint,
    create,
    update,
    updateStatus,
    remove,
  };
}
