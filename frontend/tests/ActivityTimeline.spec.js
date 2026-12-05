import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import ActivityTimeline from '../src/components/ActivityTimeline.vue';

const ACTIVITY = Object.freeze([
  {
    id: 3,
    order_id: 7,
    event_type: 'status_changed',
    actor: 'planner',
    details: { from: 'pending', to: 'in_progress' },
    created_at: '2026-12-02T11:00:00.000Z',
  },
  {
    id: 1,
    order_id: 7,
    event_type: 'created',
    actor: 'system',
    details: { source: 'sample data' },
    created_at: '2026-12-01T09:00:00.000Z',
  },
]);

describe('ActivityTimeline.vue', () => {
  it('lists the history in the order given (newest first), with who and when', () => {
    const wrapper = mount(ActivityTimeline, { props: { activity: ACTIVITY } });

    const items = wrapper.findAll('[data-testid="activity-item"]');
    expect(items).toHaveLength(2);
    expect(items[0].get('.activity__title').text()).toBe('Status changed');
    expect(items[0].get('.activity__lines').text()).toBe('Pending → In Progress');
    expect(items[0].get('.activity__meta').text()).toMatch(/^planner · \d{1,2} Dec 2026, /);
    expect(items[0].get('time').attributes('datetime')).toBe('2026-12-02T11:00:00.000Z');
    expect(items[1].get('.activity__meta').text()).toMatch(/^System · /);
  });

  it('says when there is no history yet', () => {
    const wrapper = mount(ActivityTimeline, { props: { activity: [] } });

    expect(wrapper.text()).toContain('No history recorded yet.');
  });

  it('shows why the history could not be refreshed, keeping what it has', () => {
    const wrapper = mount(ActivityTimeline, {
      props: { activity: ACTIVITY, error: 'The history could not be refreshed: Unable to reach the server.' },
    });

    expect(wrapper.get('[data-testid="activity-error"]').text()).toBe(
      'The history could not be refreshed: Unable to reach the server.',
    );
    expect(wrapper.findAll('[data-testid="activity-item"]')).toHaveLength(2);
  });
});
