import {
  ORDER_STATUSES,
  assertValidTransition,
  getAllowedNextStatuses,
  getPrimaryNextStatus,
  isTerminalStatus,
  toStatusFilterList,
} from '../domain/statusTransitions.js';
import { calculatePriorityDetails } from '../domain/priorityScore.js';
import { ConflictError, NotFoundError } from '../middleware/errorHandler.js';

const DEFAULT_SORT_DIRECTIONS = {
  priority_score: 'desc',
  due_date: 'asc',
  created_at: 'desc',
  quantity: 'desc',
  order_number: 'asc',
};

function compareValues(a, b, dir) {
  const multiplier = dir === 'desc' ? -1 : 1;
  if (typeof a === 'number' && typeof b === 'number') {
    return (a - b) * multiplier;
  }
  return String(a).localeCompare(String(b)) * multiplier;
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
  let activeCount = 0;
  let scoreTotal = 0;

  for (const order of allEnrichedOrders) {
    byStatus[order.status] = (byStatus[order.status] ?? 0) + 1;
    if (order.is_overdue) overdueCount += 1;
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
    averagePriorityScore: activeCount > 0 ? Math.round(scoreTotal / activeCount) : 0,
    byStatus,
  };
}

/**
 * Orchestrates production order business rules, priority enrichment,
 * status transitions, and dashboard summary metrics.
 */
export function createOrdersService({ ordersRepository, nowFn = () => new Date() }) {
  function enrichOrder(row, referenceDate = nowFn()) {
    const priorityDetails = calculatePriorityDetails(row, referenceDate);
    return {
      ...row,
      ...priorityDetails,
      allowed_transitions: getAllowedNextStatuses(row.status),
      primary_next_status: getPrimaryNextStatus(row.status),
    };
  }

  function generateUniqueOrderNumber(referenceDate) {
    const year = referenceDate.getUTCFullYear();
    let seq = 1000 + ordersRepository.getNextSequenceHint();
    let candidate = `PO-${year}-${seq}`;

    while (ordersRepository.findByOrderNumber(candidate)) {
      seq += 1;
      candidate = `PO-${year}-${seq}`;
    }

    return candidate;
  }

  function listOrders(filters = {}) {
    const referenceDate = nowFn();
    const { sortBy = 'priority_score', sortDir, ...repoFilters } = filters;

    const matchingRows = ordersRepository.findAll(repoFilters);
    const enrichedMatching = matchingRows.map((row) => enrichOrder(row, referenceDate));
    const sorted = sortOrders(enrichedMatching, sortBy, sortDir);

    const isUnfiltered =
      toStatusFilterList(repoFilters.status).length === 0 &&
      (!repoFilters.priority_tier || repoFilters.priority_tier === 'all') &&
      !repoFilters.workstation &&
      !repoFilters.search;

    const allRows = isUnfiltered
      ? enrichedMatching
      : ordersRepository.findAll({}).map((row) => enrichOrder(row, referenceDate));

    return {
      orders: sorted,
      summary: buildSummary(allRows, sorted.length),
    };
  }

  function getOrderById(id) {
    const row = ordersRepository.findById(id);
    if (!row) {
      throw new NotFoundError(`Production order #${id} was not found.`);
    }
    return enrichOrder(row);
  }

  function createOrder(payload) {
    const referenceDate = nowFn();
    const orderNumber = payload.order_number || generateUniqueOrderNumber(referenceDate);

    const existing = ordersRepository.findByOrderNumber(orderNumber);
    if (existing) {
      throw new ConflictError(
        `Order number "${orderNumber}" already exists.`,
        'DUPLICATE_ORDER_NUMBER',
        { order_number: orderNumber },
      );
    }

    const created = ordersRepository.create({
      ...payload,
      order_number: orderNumber,
      status: 'pending',
      created_at: referenceDate.toISOString(),
    });

    return enrichOrder(created, referenceDate);
  }

  function updateOrder(id, payload) {
    const existing = ordersRepository.findById(id);
    if (!existing) {
      throw new NotFoundError(`Production order #${id} was not found.`);
    }

    if (isTerminalStatus(existing.status)) {
      throw new ConflictError(
        `Cannot modify order #${id} while in terminal status "${existing.status}".`,
        'ORDER_TERMINAL',
        { status: existing.status },
      );
    }

    const referenceDate = nowFn();
    const updated = ordersRepository.update(id, payload, referenceDate.toISOString());
    return enrichOrder(updated, referenceDate);
  }

  function transitionOrderStatus(id, targetStatus) {
    const existing = ordersRepository.findById(id);
    if (!existing) {
      throw new NotFoundError(`Production order #${id} was not found.`);
    }

    assertValidTransition(existing.status, targetStatus);

    const referenceDate = nowFn();
    const nowIso = referenceDate.toISOString();

    const startedAt =
      targetStatus === 'in_progress' ? existing.started_at ?? nowIso : existing.started_at;
    const completedAt = targetStatus === 'completed' ? nowIso : existing.completed_at;

    const updated = ordersRepository.updateStatus(id, {
      status: targetStatus,
      started_at: startedAt,
      completed_at: completedAt,
      updated_at: nowIso,
    });

    return enrichOrder(updated, referenceDate);
  }

  function deleteOrder(id) {
    const deleted = ordersRepository.remove(id);
    if (!deleted) {
      throw new NotFoundError(`Production order #${id} was not found.`);
    }
  }

  return {
    listOrders,
    getOrderById,
    createOrder,
    updateOrder,
    transitionOrderStatus,
    deleteOrder,
  };
}
