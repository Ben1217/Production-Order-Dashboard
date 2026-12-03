import {
  ORDER_STATUSES,
  assertValidTransition,
  getAllowedNextStatuses,
  getPrimaryNextStatus,
  isTerminalStatus,
  toStatusFilterList,
} from '../domain/statusTransitions.js';
import { calculatePriorityDetails } from '../domain/priorityScore.js';
import { DEFAULT_PAGE_SIZE, resolvePage } from '../domain/pagination.js';
import { ConflictError, NotFoundError } from '../middleware/errorHandler.js';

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

  /**
   * Lists one page of orders matching the filters, plus board-wide summary metrics.
   * The priority score depends on today's date, so it is computed per request and the
   * matching set is scored and sorted in memory before the requested page is sliced off.
   */
  function listOrders(filters = {}) {
    const referenceDate = nowFn();
    const {
      sortBy = 'priority_score',
      sortDir,
      page = 1,
      pageSize = DEFAULT_PAGE_SIZE,
      ...repoFilters
    } = filters;

    const matchingRows = ordersRepository.findAll(repoFilters);
    const enrichedMatching = matchingRows.map((row) => enrichOrder(row, referenceDate));
    const sorted = sortOrders(enrichedMatching, sortBy, sortDir);
    const { offset, ...pagination } = resolvePage(sorted.length, page, pageSize);

    const isUnfiltered =
      toStatusFilterList(repoFilters.status).length === 0 &&
      (!repoFilters.priority_tier || repoFilters.priority_tier === 'all') &&
      !repoFilters.workstation &&
      !repoFilters.search;

    const allRows = isUnfiltered
      ? enrichedMatching
      : ordersRepository.findAll({}).map((row) => enrichOrder(row, referenceDate));

    return {
      orders: sorted.slice(offset, offset + pagination.pageSize),
      pagination,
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
    // Stored uppercase so lookups are exact and duplicates are caught regardless of case.
    const orderNumber = payload.order_number
      ? payload.order_number.toUpperCase()
      : generateUniqueOrderNumber(referenceDate);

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
   * Applies a status change, field edits, or both. Every rule is checked before anything is
   * written, and the change is saved in one UPDATE, so a rejected request changes nothing.
   */
  function updateOrder(id, { status, ...fieldEdits }) {
    const existing = ordersRepository.findById(id);
    if (!existing) {
      throw new NotFoundError(`Production order #${id} was not found.`);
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

    const updated = ordersRepository.update(id, { ...fieldEdits, ...statusChange }, nowIso);
    return enrichOrder(updated, referenceDate);
  }

  function transitionOrderStatus(id, targetStatus) {
    return updateOrder(id, { status: targetStatus });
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
