import { describe, expect, it } from 'vitest';
import {
  calculateDaysUntilDue,
  calculatePriorityDetails,
  getPriorityBand,
  parseIsoDateToUtcMs,
} from '../src/domain/priorityScore.js';
import {
  ORDER_STATUSES,
  InvalidTransitionError,
  assertValidTransition,
  canTransition,
  getAllowedNextStatuses,
  getPrimaryNextStatus,
  toStatusFilterList,
} from '../src/domain/statusTransitions.js';

const REFERENCE = new Date('2026-12-02T10:00:00.000Z');

/** Formats a due date `days` calendar days away from REFERENCE (UTC). */
function dueIn(days) {
  const date = new Date(Date.UTC(2026, 11, 2 + days));
  return date.toISOString().slice(0, 10);
}

/**
 * Score of a "low" tier (weight 10), quantity-1 (factor 0) order, so the result
 * isolates the due-date urgency bonus and the status modifier.
 */
function baselineScore(days, status = 'pending') {
  return calculatePriorityDetails(
    { priority_tier: 'low', quantity: 1, status, due_date: dueIn(days) },
    REFERENCE,
  ).priority_score;
}

describe('priorityScore', () => {
  describe('parseIsoDateToUtcMs', () => {
    it('parses a valid calendar date to UTC midnight', () => {
      expect(parseIsoDateToUtcMs('2026-12-02')).toBe(Date.UTC(2026, 11, 2));
    });

    it.each(['2026-02-30', '2026-13-01', '26-12-01', '2026-1-01', '', null, undefined])(
      'rejects %j',
      (value) => {
        expect(() => parseIsoDateToUtcMs(value)).toThrow();
      },
    );
  });

  describe('calculateDaysUntilDue', () => {
    it('counts whole UTC calendar days regardless of the time of day', () => {
      const lateEvening = new Date('2026-12-02T23:59:59.000Z');
      expect(calculateDaysUntilDue('2026-12-02', lateEvening)).toBe(0);
      expect(calculateDaysUntilDue('2026-12-03', lateEvening)).toBe(1);
      expect(calculateDaysUntilDue('2026-12-01', lateEvening)).toBe(-1);
    });
  });

  describe('due-date urgency bands', () => {
    it.each([
      [-6, 55], // overdue bonus capped at +45
      [-5, 55], // 35 + 5 * 2 = 45 (cap reached)
      [-1, 47], // 35 + 1 * 2
      [0, 40], // due today +30
      [1, 34], // due tomorrow +24
      [2, 26], // 2-3 days +16
      [3, 26],
      [4, 18], // 4-7 days +8
      [7, 18],
      [8, 14], // 8-14 days +4
      [14, 14],
      [15, 12], // 15-30 days +2
      [30, 12],
      [31, 10], // more than 30 days away: no bonus
    ])('due in %i day(s) scores %i for a low-tier, quantity-1 pending order', (days, expected) => {
      expect(baselineScore(days)).toBe(expected);
    });
  });

  describe('batch volume factor', () => {
    it.each([
      [1, 0],
      [10, 3],
      [100, 5],
      [500, 7],
      [1_000, 8],
      [50_000, 12],
      [1_000_000, 15], // the largest quantity an order can have earns the full +15
    ])('quantity %i adds %i points', (quantity, factor) => {
      const { priority_score } = calculatePriorityDetails(
        { priority_tier: 'low', quantity, status: 'pending', due_date: dueIn(60) },
        REFERENCE,
      );
      expect(priority_score).toBe(10 + factor);
    });
  });

  describe('ranking behaviour', () => {
    function scoreFor({ quantity = 100, days = 20, tier = 'normal' } = {}) {
      return calculatePriorityDetails(
        { priority_tier: tier, quantity, status: 'pending', due_date: dueIn(days) },
        REFERENCE,
      ).priority_score;
    }

    it('never scores a larger batch lower than a smaller one with the same due date', () => {
      const quantities = [1, 2, 10, 50, 100, 500, 1_000, 5_000, 50_000, 250_000, 1_000_000];
      const scores = quantities.map((quantity) => scoreFor({ quantity }));

      scores.slice(1).forEach((score, index) => expect(score).toBeGreaterThanOrEqual(scores[index]));
    });

    it('never scores a later due date higher than an earlier one with the same quantity', () => {
      const daysAway = [-10, -3, -1, 0, 1, 2, 5, 7, 10, 14, 20, 30, 45, 90, 365];
      const scores = daysAway.map((days) => scoreFor({ days }));

      scores.slice(1).forEach((score, index) => expect(score).toBeLessThanOrEqual(scores[index]));
    });

    it('ranks 50,000 units above 500 units when everything else is equal', () => {
      expect(scoreFor({ quantity: 50_000 })).toBeGreaterThan(scoreFor({ quantity: 500 }));
    });

    it('ranks an order due in 10 days above one due in 90 days when everything else is equal', () => {
      expect(scoreFor({ days: 10 })).toBeGreaterThan(scoreFor({ days: 90 }));
    });

    it('returns the same result for the same order and date every time', () => {
      const order = { priority_tier: 'high', quantity: 750, status: 'in_progress', due_date: dueIn(2) };

      expect(calculatePriorityDetails(order, REFERENCE)).toEqual(
        calculatePriorityDetails({ ...order }, REFERENCE),
      );
    });
  });

  describe('score bounds and status modifiers', () => {
    it('clamps active scores to a minimum of 1', () => {
      // low tier 10 + no urgency + quantity factor 0 - on_hold 10 = 0 -> clamped to 1
      const details = calculatePriorityDetails(
        { priority_tier: 'low', quantity: 1, status: 'on_hold', due_date: dueIn(60) },
        REFERENCE,
      );
      expect(details.priority_score).toBe(1);
      expect(details.priority_band).toBe('low');
    });

    it('clamps scores to a maximum of 100', () => {
      // urgent 65 + overdue 45 + quantity 9 + in_progress 5 = 124 -> 100
      const details = calculatePriorityDetails(
        { priority_tier: 'urgent', quantity: 5000, status: 'in_progress', due_date: dueIn(-20) },
        REFERENCE,
      );
      expect(details.priority_score).toBe(100);
      expect(details.priority_band).toBe('critical');
      expect(details.is_overdue).toBe(true);
    });

    it('adds +5 for in_progress and -10 for on_hold', () => {
      expect(baselineScore(0, 'in_progress')).toBe(45);
      expect(baselineScore(0, 'on_hold')).toBe(30);
    });

    it('scores terminal orders 0 and never flags them overdue', () => {
      for (const status of ['completed', 'cancelled']) {
        expect(
          calculatePriorityDetails(
            { priority_tier: 'urgent', quantity: 500, status, due_date: dueIn(-3) },
            REFERENCE,
          ),
        ).toEqual({ priority_score: 0, priority_band: 'none', days_until_due: -3, is_overdue: false });
      }
    });
  });

  describe('getPriorityBand', () => {
    it.each([
      [100, 'critical'],
      [80, 'critical'],
      [79, 'high'],
      [60, 'high'],
      [59, 'medium'],
      [35, 'medium'],
      [34, 'low'],
      [1, 'low'],
      [0, 'none'],
    ])('maps score %i to band "%s"', (score, band) => {
      expect(getPriorityBand(score, 'pending')).toBe(band);
    });

    it('returns "none" for terminal statuses regardless of score', () => {
      expect(getPriorityBand(95, 'completed')).toBe('none');
      expect(getPriorityBand(95, 'cancelled')).toBe('none');
    });
  });
});

describe('statusTransitions', () => {
  // Written out explicitly so an accidental change to the state machine fails this spec.
  const EXPECTED_TRANSITIONS = {
    pending: ['in_progress', 'on_hold', 'cancelled'],
    in_progress: ['on_hold', 'completed', 'cancelled'],
    on_hold: ['in_progress', 'cancelled'],
    completed: [],
    cancelled: [],
  };

  const ALL_PAIRS = ORDER_STATUSES.flatMap((from) => ORDER_STATUSES.map((to) => [from, to]));

  it.each(ALL_PAIRS)('canTransition(%s -> %s) matches the lifecycle spec', (from, to) => {
    expect(canTransition(from, to)).toBe(EXPECTED_TRANSITIONS[from].includes(to));
  });

  it('rejects unknown statuses on either side', () => {
    expect(canTransition('pending', 'shipped')).toBe(false);
    expect(canTransition('shipped', 'pending')).toBe(false);
    expect(getAllowedNextStatuses('shipped')).toEqual([]);
  });

  it('keeps every primary toggle target inside the allowed transitions', () => {
    for (const status of ORDER_STATUSES) {
      const primary = getPrimaryNextStatus(status);
      if (primary === null) {
        expect(EXPECTED_TRANSITIONS[status]).toEqual([]);
      } else {
        expect(getAllowedNextStatuses(status)).toContain(primary);
      }
    }
  });

  it('returns a copy of the allowed transitions so callers cannot mutate the state machine', () => {
    const allowed = getAllowedNextStatuses('pending');
    allowed.push('completed');
    expect(getAllowedNextStatuses('pending')).toEqual(EXPECTED_TRANSITIONS.pending);
  });

  it('throws a 409 InvalidTransitionError describing the allowed targets', () => {
    let caught;
    try {
      assertValidTransition('completed', 'in_progress');
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(InvalidTransitionError);
    expect(caught.statusCode).toBe(409);
    expect(caught.code).toBe('INVALID_STATUS_TRANSITION');
    expect(caught.details).toEqual({
      fromStatus: 'completed',
      toStatus: 'in_progress',
      allowedTransitions: [],
    });
    expect(caught.message).toContain('none (terminal status)');
  });

  describe('toStatusFilterList', () => {
    it.each([
      [undefined, []],
      [null, []],
      ['', []],
      ['all', []],
      [['pending', 'all'], []],
      ['pending', ['pending']],
      [['on_hold', 'pending', 'on_hold', ''], ['on_hold', 'pending']],
    ])('normalizes %j to %j', (input, expected) => {
      expect(toStatusFilterList(input)).toEqual(expected);
    });
  });
});
