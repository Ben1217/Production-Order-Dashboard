import { describe, expect, it } from 'vitest';
import {
  PRIORITY_TIERS,
  calculatePriorityDetails,
  explainPriorityScore,
} from '../src/domain/priorityScore.js';

const REFERENCE = new Date('2026-12-02T10:00:00.000Z');

function order(overrides = {}) {
  return { priority_tier: 'high', due_date: '2026-12-04', quantity: 100, status: 'in_progress', ...overrides };
}

function factorPoints(explanation) {
  return Object.fromEntries(explanation.factors.map(({ factor, points }) => [factor, points]));
}

describe('explainPriorityScore', () => {
  it('lists the four factors of the existing formula with their points', () => {
    const explanation = explainPriorityScore(order(), REFERENCE);

    // high tier 45, due in 2 days (within 3) 16, 100 units log-scaled 5, in progress +5
    expect(factorPoints(explanation)).toEqual({ tier: 45, due_date: 16, quantity: 5, status: 5 });
    expect(explanation.raw_score).toBe(71);
    expect(explanation.priority_score).toBe(71);
    expect(explanation.priority_band).toBe('high');
    expect(explanation.note).toBeNull();
  });

  it.each([
    ...PRIORITY_TIERS.map((tier) => ({ priority_tier: tier })),
    { due_date: '2026-11-20' },
    { due_date: '2026-12-02' },
    { due_date: '2026-12-03' },
    { due_date: '2026-12-09' },
    { due_date: '2026-12-16' },
    { due_date: '2026-12-31' },
    { due_date: '2027-03-01' },
    { quantity: 1 },
    { quantity: 1_000_000 },
    { status: 'pending' },
    { status: 'on_hold' },
    { priority_tier: 'low', due_date: '2027-06-01', quantity: 1, status: 'on_hold' },
    { priority_tier: 'urgent', due_date: '2026-10-01', quantity: 1_000_000 },
  ])('agrees with the score the dashboard shows for %o', (overrides) => {
    const explanation = explainPriorityScore(order(overrides), REFERENCE);
    const details = calculatePriorityDetails(order(overrides), REFERENCE);

    expect(explanation).toMatchObject(details);
    const factorTotal = explanation.factors.reduce((sum, { points }) => sum + points, 0);
    expect(factorTotal).toBe(explanation.raw_score);
  });

  it('explains each factor in words', () => {
    const texts = (overrides) =>
      Object.fromEntries(
        explainPriorityScore(order(overrides), REFERENCE).factors.map(({ factor, explanation }) => [factor, explanation]),
      );

    expect(texts({})).toEqual({
      tier: 'High tier adds 45 points.',
      due_date: 'Due in 2 days (within 3 days) adds 16 points.',
      quantity: '100 units add 5 points (log scale: 1 unit adds 0, 1,000,000 units add 15).',
      status: 'In progress adds 5 points.',
    });
    expect(texts({ due_date: '2026-11-29', status: 'on_hold', quantity: 1 })).toMatchObject({
      due_date: 'Overdue by 3 days: 35 + 2 per day late = 41 points (at most 45).',
      quantity: '1 unit adds 0 points (log scale: 1 unit adds 0, 1,000,000 units add 15).',
      status: 'On hold subtracts 10 points.',
    });
    expect(texts({ due_date: '2026-12-02', status: 'pending' })).toMatchObject({
      due_date: 'Due today adds 30 points.',
      status: 'Pending adds no points.',
    });
    expect(texts({ due_date: '2027-02-01' }).due_date).toBe('Due in 61 days: more than 30 days away, so it adds no points.');
  });

  it('says when the total was kept within 1 to 100', () => {
    const capped = explainPriorityScore(
      order({ priority_tier: 'urgent', due_date: '2026-10-01', quantity: 1_000_000 }),
      REFERENCE,
    );

    expect(capped.raw_score).toBe(130);
    expect(capped.priority_score).toBe(100);
    expect(capped.note).toBe('The factors add up to 130; scores are kept between 1 and 100, so it counts as 100.');
  });

  it('explains why finished orders score 0', () => {
    const explanation = explainPriorityScore(order({ status: 'completed' }), REFERENCE);

    expect(explanation).toMatchObject({ priority_score: 0, priority_band: 'none', raw_score: 0, factors: [] });
    expect(explanation.note).toBe('Completed orders are finished, so they are not scheduled and score 0.');
  });
});
