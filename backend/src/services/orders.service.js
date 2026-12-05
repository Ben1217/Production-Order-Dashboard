import {
  ORDER_STATUSES,
  assertValidTransition,
  getAllowedNextStatuses,
  getPrimaryNextStatus,
  isTerminalStatus,
  toStatusFilterList,
} from '../domain/statusTransitions.js';
import { calculatePriorityDetails, explainPriorityScore } from '../domain/priorityScore.js';
import { calculateProgress, summarizeProduction } from '../domain/production.js';
import { buildAttentionList, matchesDueFilter } from '../domain/dashboard.js';
import { DEFAULT_PAGE_SIZE, resolvePage } from '../domain/pagination.js';
import { ConflictError, NotFoundError, ValidationError } from '../middleware/errorHandler.js';
import { createOrdersRepository } from '../repositories/orders.repository.js';
import { createActivityRepository } from '../repositories/activity.repository.js';

/** Edits to these fields are listed in an order's history; status and production have their own entries. */
const TRACKED_FIELDS = Object.freeze([
  'product_name',
  'sku',
  'quantity',
  'workstation',
  'priority_tier',
  'due_date',
  'notes',
]);

const DEFAULT_SORT_DIRECTIONS = {
  priority_score: 'desc',
  due_date: 'asc',
  created_at: 'desc',
  quantity: 'desc',
  order_number: 'asc',
};

// Natural ordering for text columns, so "PO-2026-999" sorts before "PO-2026-1000".
// One shared collator is much faster than calling localeCompare with options per comparison.
const textCollator = new Intl.Collator('en', { numeric: true });

function compareValues(a, b, dir) {
  const multiplier = dir === 'desc' ? -1 : 1;
  if (typeof a === 'number' && typeof b === 'number') {
    return (a - b) * multiplier;
  }
  return textCollator.compare(String(a), String(b)) * multiplier;
}

function sortOrders(orders, sortBy = 'priority_score', sortDir) {
  const direction = sortDir || DEFAULT_SORT_DIRECTIONS[sortBy] || 'desc';

  return [...orders].sort((a, b) => {
    const primary = compareValues(a[sortBy], b[sortBy], direction);
    if (primary !== 0) return primary;

    const dueTie = compareValues(a.due_date, b.due_date, 'asc');
    if (dueTie !== 0) return dueTie;

    return a.id - b.id;
  });
}

function buildSummary(allEnrichedOrders, filteredCount) {
  const byStatus = Object.fromEntries(ORDER_STATUSES.map((status) => [status, 0]));
  let overdueCount = 0;
  let dueSoonCount = 0;
  let activeCount = 0;
  let scoreTotal = 0;

  for (const order of allEnrichedOrders) {
    byStatus[order.status] = (byStatus[order.status] ?? 0) + 1;
    if (order.is_overdue) overdueCount += 1;
    if (matchesDueFilter(order, 'due_soon')) dueSoonCount += 1;
    if (!isTerminalStatus(order.status)) {
      activeCount += 1;
      scoreTotal += order.priority_score;
    }
  }

  return {
    total: allEnrichedOrders.length,
    filteredTotal: filteredCount,
    activeCount,
    overdueCount,
    dueSoonCount,
    averagePriorityScore: activeCount > 0 ? Math.round(scoreTotal / activeCount) : 0,
    byStatus,
    attention: buildAttentionList(allEnrichedOrders),
    production: summarizeProduction(allEnrichedOrders),
  };
}

/** True when no filter narrows the list, so the matching orders are the whole board. */
function isUnfiltered({ status, priority_tier: priorityTier, workstation, search, due }) {
  return (
    toStatusFilterList(status).length === 0 &&
    (!priorityTier || priorityTier === 'all') &&
    !workstation &&
    !search &&
    (!due || due === 'all')
  );
}

/** The tracked fields an edit actually changes, as `{ field: { from, to } }`. */
function listFieldChanges(existing, fieldEdits) {
  return Object.fromEntries(
    TRACKED_FIELDS.filter((field) => fieldEdits[field] !== undefined && fieldEdits[field] !== existing[field]).map(
      (field) => [field, { from: existing[field], to: fieldEdits[field] }],
    ),
  );
}

/**
 * The produced quantity after a change, checked against the order:
 * - units can be recorded only once the order has been started (now or earlier);
 * - they can never exceed the planned quantity, including a lowered one;
 * - completing without a count fills the order to its plan, while a count sent with the
 *   completion records a short run.
 */
function resolveCompletedQuantity(id, existing, fieldEdits, statusChange) {
  const plannedQuantity = fieldEdits.quantity ?? existing.quantity;
  const sentQuantity = fieldEdits.completed_quantity;

  if (sentQuantity !== undefined) {
    if (!(statusChange.started_at ?? existing.started_at)) {
      throw new ConflictError(
        `Order #${id} has not been started; start it before recording produced units.`,
        'ORDER_NOT_STARTED',
        { status: statusChange.status ?? existing.status },
      );
    }
    if (sentQuantity > plannedQuantity) {
      const message = `Produced quantity cannot exceed the planned quantity of ${plannedQuantity}.`;
      throw new ValidationError(message, [{ path: 'completed_quantity', message }]);
    }
    return sentQuantity;
  }

  const completedQuantity = statusChange.status === 'completed' ? plannedQuantity : existing.completed_quantity;
  if (completedQuantity > plannedQuantity) {
    const message = `Quantity cannot be less than the ${completedQuantity} units already produced.`;
    throw new ValidationError(message, [{ path: 'quantity', message }]);
  }
  return completedQuantity;
}

function orderNotFound(id) {
  return new NotFoundError(`Production order #${id} was not found.`);
}

/**
 * Orchestrates production order business rules, priority enrichment,
 * status transitions, and dashboard summary metrics.
 *
 * Every change runs in one database transaction: the order is read (and locked on
 * PostgreSQL), every rule is checked, then it is written, so concurrent requests
 * cannot interleave and a rejected request changes nothing.
 *
 * @param {{ db: import('../config/database.js').SqlClient, nowFn?: () => Date }} options
 */
export function createOrdersService({ db, nowFn = () => new Date() }) {
  if (!db) {
    throw new Error('createOrdersService requires a database client.');
  }
  const ordersRepository = createOrdersRepository(db);
  const activityRepository = createActivityRepository(db);

  /** Runs `work` in one transaction, with repositories bound to that transaction. */
  function inTransaction(work) {
    return db.transaction((tx) =>
      work({ orders: createOrdersRepository(tx), activity: createActivityRepository(tx) }),
    );
  }

  function enrichOrder(row, referenceDate = nowFn()) {
    const priorityDetails = calculatePriorityDetails(row, referenceDate);
    return {
      ...row,
      ...priorityDetails,
      ...calculateProgress(row),
      allowed_transitions: getAllowedNextStatuses(row.status),
      primary_next_status: getPrimaryNextStatus(row.status),
    };
  }

  /** A single order as its detail view needs it: enriched, plus why it has its priority score. */
  function enrichOrderDetail(row, referenceDate = nowFn()) {
    const { raw_score: rawScore, factors, note } = explainPriorityScore(row, referenceDate);
    return {
      ...enrichOrder(row, referenceDate),
      priority_breakdown: { raw_score: rawScore, factors, note },
    };
  }

  /** History entries for one saved change: field edits, then produced units, then the status move. */
  async function recordChangeHistory(activity, { existing, updated, fieldEdits, actor, createdAt }) {
    const record = (eventType, details) =>
      activity.record({ orderId: existing.id, eventType, actor, details, createdAt });

    const changes = listFieldChanges(existing, fieldEdits);
    if (Object.keys(changes).length > 0) {
      await record('updated', { changes });
    }
    if (updated.completed_quantity !== existing.completed_quantity) {
      await record('production_recorded', {
        from: existing.completed_quantity,
        to: updated.completed_quantity,
        quantity: updated.quantity,
      });
    }
    if (updated.status !== existing.status) {
      await record('status_changed', { from: existing.status, to: updated.status });
    }
  }

  async function generateUniqueOrderNumber(orders, referenceDate) {
    const year = referenceDate.getUTCFullYear();
    let seq = 1000 + (await orders.getNextSequenceHint());
    let candidate = `PO-${year}-${seq}`;

    while (await orders.findByOrderNumber(candidate)) {
      seq += 1;
      candidate = `PO-${year}-${seq}`;
    }

    return candidate;
  }

  /**
   * Every order matching the filters, scored and sorted. The priority score and the due
   * window depend on today's date, so they are computed per request, in memory; the
   * database applies the other filters.
   */
  async function findMatchingOrders({ sortBy = 'priority_score', sortDir, due = 'all', ...repoFilters }, referenceDate) {
    const rows = await ordersRepository.findAll(repoFilters);
    const matching = rows
      .map((row) => enrichOrder(row, referenceDate))
      .filter((order) => matchesDueFilter(order, due));
    return sortOrders(matching, sortBy, sortDir);
  }

  /**
   * Lists one page of orders matching the filters, plus board-wide summary metrics.
   * The matching set is scored and sorted before the requested page is sliced off.
   */
  async function listOrders(filters = {}) {
    const referenceDate = nowFn();
    const { page = 1, pageSize = DEFAULT_PAGE_SIZE, ...matchFilters } = filters;

    const sorted = await findMatchingOrders(matchFilters, referenceDate);
    const { offset, ...pagination } = resolvePage(sorted.length, page, pageSize);

    const allOrders = isUnfiltered(matchFilters)
      ? sorted
      : (await ordersRepository.findAll({})).map((row) => enrichOrder(row, referenceDate));

    return {
      orders: sorted.slice(offset, offset + pagination.pageSize),
      pagination,
      summary: buildSummary(allOrders, sorted.length),
    };
  }

  /** Every order matching the filters, in list order, for export: no page is sliced off. */
  async function exportOrders(filters = {}) {
    const referenceDate = nowFn();
    const { page: _page, pageSize: _pageSize, ...matchFilters } = filters;
    return { orders: await findMatchingOrders(matchFilters, referenceDate), generatedAt: referenceDate };
  }

  async function getOrderById(id) {
    const row = await ordersRepository.findById(id);
    if (!row) {
      throw orderNotFound(id);
    }
    return enrichOrderDetail(row);
  }

  /** The order's history, newest first. */
  async function listOrderActivity(id) {
    if (!(await ordersRepository.findById(id))) {
      throw orderNotFound(id);
    }
    return activityRepository.listForOrder(id);
  }

  /** @param {{ actor?: string }} [context] who made the change, for the order's history */
  async function createOrder(payload, { actor = '' } = {}) {
    const referenceDate = nowFn();

    return inTransaction(async ({ orders, activity }) => {
      await orders.lockOrderNumbers();
      // Stored uppercase so lookups are exact and duplicates are caught regardless of case.
      const orderNumber = payload.order_number
        ? payload.order_number.toUpperCase()
        : await generateUniqueOrderNumber(orders, referenceDate);

      if (await orders.findByOrderNumber(orderNumber)) {
        throw new ConflictError(
          `Order number "${orderNumber}" already exists.`,
          'DUPLICATE_ORDER_NUMBER',
          { order_number: orderNumber },
        );
      }

      const created = await orders.create({
        ...payload,
        order_number: orderNumber,
        status: 'pending',
        created_at: referenceDate.toISOString(),
      });
      await activity.record({
        orderId: created.id,
        eventType: 'created',
        actor,
        details: {
          order_number: created.order_number,
          quantity: created.quantity,
          priority_tier: created.priority_tier,
          due_date: created.due_date,
        },
        createdAt: created.created_at,
      });
      return enrichOrderDetail(created, referenceDate);
    });
  }

  /**
   * Columns written when an order moves to `targetStatus`. Throws InvalidTransitionError (409)
   * when the lifecycle does not allow the move, including any move out of a final status.
   */
  function buildStatusChange(existing, targetStatus, nowIso) {
    assertValidTransition(existing.status, targetStatus);
    return {
      status: targetStatus,
      started_at: targetStatus === 'in_progress' ? existing.started_at ?? nowIso : existing.started_at,
      completed_at: targetStatus === 'completed' ? nowIso : existing.completed_at,
    };
  }

  /**
   * Applies a status change, field edits, produced units, or any mix of them. Every rule is
   * checked before anything is written, and the change and its history entries are saved in
   * one transaction, so a rejected request changes nothing.
   *
   * @param {{ actor?: string }} [context] who made the change, for the order's history
   */
  async function updateOrder(id, { status, ...fieldEdits }, { actor = '' } = {}) {
    return inTransaction(async ({ orders, activity }) => {
      const existing = await orders.findById(id, { forUpdate: true });
      if (!existing) {
        throw orderNotFound(id);
      }

      if (Object.keys(fieldEdits).length > 0 && isTerminalStatus(existing.status)) {
        throw new ConflictError(
          `Cannot modify order #${id} while in terminal status "${existing.status}".`,
          'ORDER_TERMINAL',
          { status: existing.status },
        );
      }

      const referenceDate = nowFn();
      const nowIso = referenceDate.toISOString();
      const statusChange = status === undefined ? {} : buildStatusChange(existing, status, nowIso);
      const completedQuantity = resolveCompletedQuantity(id, existing, fieldEdits, statusChange);

      const updated = await orders.update(
        id,
        { ...fieldEdits, ...statusChange, completed_quantity: completedQuantity },
        nowIso,
      );
      await recordChangeHistory(activity, { existing, updated, fieldEdits, actor, createdAt: nowIso });
      return enrichOrderDetail(updated, referenceDate);
    });
  }

  function transitionOrderStatus(id, targetStatus, context) {
    return updateOrder(id, { status: targetStatus }, context);
  }

  async function deleteOrder(id) {
    const deleted = await ordersRepository.remove(id);
    if (!deleted) {
      throw orderNotFound(id);
    }
  }

  return {
    listOrders,
    exportOrders,
    getOrderById,
    listOrderActivity,
    createOrder,
    updateOrder,
    transitionOrderStatus,
    deleteOrder,
  };
}
