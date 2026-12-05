import { describe, expect, it } from 'vitest';
import { calculateProgress, summarizeProduction } from '../src/domain/production.js';
import { DUE_SOON_DAYS, buildAttentionList, getAttentionReasons, matchesDueFilter } from '../src/domain/dashboard.js';

describe('calculateProgress', () => {
  it('returns the units still to make and the share made so far', () => {
    expect(calculateProgress({ quantity: 120, completed_quantity: 30 })).toEqual({
      remaining_quantity: 90,
      progress_percent: 25,
    });
  });

  it('rounds down, so an order shows 100% only when every unit is made', () => {
    expect(calculateProgress({ quantity: 200, completed_quantity: 199 }).progress_percent).toBe(99);
    expect(calculateProgress({ quantity: 200, completed_quantity: 200 })).toEqual({
      remaining_quantity: 0,
      progress_percent: 100,
    });
  });
});

describe('summarizeProduction', () => {
  it('totals planned and produced units per workstation, leaving out cancelled orders', () => {
    const summary = summarizeProduction([
      { workstation: 'Line A', status: 'in_progress', quantity: 100, completed_quantity: 40 },
      { workstation: 'Line A', status: 'completed', quantity: 50, completed_quantity: 50 },
      { workstation: 'Line B', status: 'pending', quantity: 200, completed_quantity: 0 },
      { workstation: 'Line B', status: 'cancelled', quantity: 999, completed_quantity: 10 },
    ]);

    expect(summary).toEqual({
      plannedUnits: 350,
      completedUnits: 90,
      remainingUnits: 260,
      completionPercent: 25,
      byWorkstation: [
        { workstation: 'Line B', plannedUnits: 200, completedUnits: 0, orderCount: 1 },
        { workstation: 'Line A', plannedUnits: 150, completedUnits: 90, orderCount: 2 },
      ],
    });
  });

  it('reports zero progress when nothing is planned', () => {
    expect(summarizeProduction([])).toEqual({
      plannedUnits: 0,
      completedUnits: 0,
      remainingUnits: 0,
      completionPercent: 0,
      byWorkstation: [],
    });
  });
});

describe('matchesDueFilter', () => {
  const active = (days) => ({ status: 'in_progress', days_until_due: days, is_overdue: days < 0 });

  it('keeps only overdue orders for "overdue"', () => {
    expect(matchesDueFilter(active(-1), 'overdue')).toBe(true);
    expect(matchesDueFilter(active(0), 'overdue')).toBe(false);
  });

  it(`keeps active orders due from today to ${DUE_SOON_DAYS} days out for "due_soon"`, () => {
    expect(matchesDueFilter(active(0), 'due_soon')).toBe(true);
    expect(matchesDueFilter(active(DUE_SOON_DAYS), 'due_soon')).toBe(true);
    expect(matchesDueFilter(active(DUE_SOON_DAYS + 1), 'due_soon')).toBe(false);
    expect(matchesDueFilter(active(-1), 'due_soon')).toBe(false);
    expect(matchesDueFilter({ status: 'completed', days_until_due: 2, is_overdue: false }, 'due_soon')).toBe(false);
  });

  it('keeps every order for "all" or no filter', () => {
    expect(matchesDueFilter(active(40), 'all')).toBe(true);
    expect(matchesDueFilter(active(40), undefined)).toBe(true);
  });
});

describe('attention list', () => {
  const base = { status: 'in_progress', is_overdue: false, priority_band: 'medium', days_until_due: 5 };

  it('flags overdue, on-hold and critical-priority orders, and nothing finished', () => {
    expect(getAttentionReasons({ ...base, is_overdue: true, days_until_due: -2 })).toEqual(['overdue']);
    expect(getAttentionReasons({ ...base, status: 'on_hold' })).toEqual(['on_hold']);
    expect(getAttentionReasons({ ...base, priority_band: 'critical', is_overdue: true })).toEqual(['overdue', 'critical']);
    expect(getAttentionReasons(base)).toEqual([]);
    expect(getAttentionReasons({ ...base, status: 'completed', priority_band: 'none' })).toEqual([]);
  });

  it('counts every flagged order and lists the highest-priority ones first', () => {
    const orders = [
      { ...base, id: 1, order_number: 'PO-1', priority_score: 50, status: 'on_hold' },
      { ...base, id: 2, order_number: 'PO-2', priority_score: 90, priority_band: 'critical' },
      { ...base, id: 3, order_number: 'PO-3', priority_score: 99 },
      { ...base, id: 4, order_number: 'PO-4', priority_score: 70, is_overdue: true, days_until_due: -1 },
    ];

    const attention = buildAttentionList(orders, 2);

    expect(attention.count).toBe(3);
    expect(attention.orders.map(({ order_number, reasons }) => [order_number, reasons])).toEqual([
      ['PO-2', ['critical']],
      ['PO-4', ['overdue']],
    ]);
  });
});
