import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import PriorityBreakdown from '../src/components/PriorityBreakdown.vue';

const BREAKDOWN = Object.freeze({
  raw_score: 56,
  note: null,
  factors: [
    { factor: 'tier', label: 'Priority tier', points: 45, explanation: 'High tier adds 45 points.' },
    { factor: 'due_date', label: 'Due date', points: 16, explanation: 'Due in 2 days (within 3 days) adds 16 points.' },
    { factor: 'quantity', label: 'Quantity', points: 5, explanation: '100 units add 5 points.' },
    { factor: 'status', label: 'Status', points: -10, explanation: 'On hold subtracts 10 points.' },
  ],
});

function rows(wrapper) {
  return wrapper.findAll('[data-testid="priority-factor"]').map((row) => ({
    label: row.get('.factor__label').text(),
    points: row.get('.factor__points').text(),
    explanation: row.get('.factor__explanation').text(),
  }));
}

describe('PriorityBreakdown.vue', () => {
  it('lists every factor with its signed points and the reason', () => {
    const wrapper = mount(PriorityBreakdown, { props: { breakdown: BREAKDOWN, score: 56 } });

    expect(rows(wrapper)).toEqual([
      { label: 'Priority tier', points: '+45', explanation: 'High tier adds 45 points.' },
      { label: 'Due date', points: '+16', explanation: 'Due in 2 days (within 3 days) adds 16 points.' },
      { label: 'Quantity', points: '+5', explanation: '100 units add 5 points.' },
      { label: 'Status', points: '−10', explanation: 'On hold subtracts 10 points.' },
    ]);
    expect(wrapper.get('[data-testid="priority-total"]').text()).toBe('Score 56 out of 100');
  });

  it('explains when the total was kept within 1 to 100', () => {
    const note = 'The factors add up to 130; scores are kept between 1 and 100, so it counts as 100.';
    const wrapper = mount(PriorityBreakdown, {
      props: { breakdown: { ...BREAKDOWN, raw_score: 130, note }, score: 100 },
    });

    expect(wrapper.get('[data-testid="priority-note"]').text()).toBe(note);
  });

  it('shows only the reason for a finished order, which has no factors', () => {
    const note = 'Completed orders are finished, so they are not scheduled and score 0.';
    const wrapper = mount(PriorityBreakdown, {
      props: { breakdown: { raw_score: 0, factors: [], note }, score: 0 },
    });

    expect(wrapper.findAll('[data-testid="priority-factor"]')).toHaveLength(0);
    expect(wrapper.find('[data-testid="priority-total"]').exists()).toBe(false);
    expect(wrapper.get('[data-testid="priority-note"]').text()).toBe(note);
  });
});
