/**
 * Production progress: units made against units planned.
 */

/**
 * Units still to make and the share made so far. The percentage rounds down, so an order
 * reads 100% only when every planned unit has been made.
 *
 * @param {{ quantity: number, completed_quantity?: number }} order
 * @returns {{ remaining_quantity: number, progress_percent: number }}
 */
export function calculateProgress({ quantity, completed_quantity: completedQuantity = 0 }) {
  return {
    remaining_quantity: Math.max(0, quantity - completedQuantity),
    progress_percent: quantity > 0 ? Math.floor((completedQuantity * 100) / quantity) : 0,
  };
}

function percentOf(part, whole) {
  return whole > 0 ? Math.floor((part * 100) / whole) : 0;
}

/**
 * Planned versus produced units across orders, overall and per workstation (most planned
 * first). Cancelled orders are left out: their units will never be made.
 *
 * @param {{ workstation: string, status: string, quantity: number, completed_quantity: number }[]} orders
 */
export function summarizeProduction(orders) {
  const byWorkstation = new Map();
  let plannedUnits = 0;
  let completedUnits = 0;

  for (const order of orders) {
    if (order.status === 'cancelled') continue;
    plannedUnits += order.quantity;
    completedUnits += order.completed_quantity;

    const totals = byWorkstation.get(order.workstation) ?? { plannedUnits: 0, completedUnits: 0, orderCount: 0 };
    byWorkstation.set(order.workstation, {
      plannedUnits: totals.plannedUnits + order.quantity,
      completedUnits: totals.completedUnits + order.completed_quantity,
      orderCount: totals.orderCount + 1,
    });
  }

  return {
    plannedUnits,
    completedUnits,
    remainingUnits: plannedUnits - completedUnits,
    completionPercent: percentOf(completedUnits, plannedUnits),
    byWorkstation: [...byWorkstation]
      .map(([workstation, totals]) => ({ workstation, ...totals }))
      .sort((a, b) => b.plannedUnits - a.plannedUnits || a.workstation.localeCompare(b.workstation)),
  };
}
