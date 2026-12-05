import { afterEach, describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import KpiSummary from '../src/components/KpiSummary.vue';

const SUMMARY = {
  total: 1250,
  filteredTotal: 1250,
  activeCount: 1180,
  overdueCount: 3,
  dueSoonCount: 12,
  averagePriorityScore: 57,
  byStatus: { pending: 700, in_progress: 400, on_hold: 80, completed: 50, cancelled: 20 },
};

describe('KpiSummary.vue', () => {
  let wrapper;

  function mountSummary(props = {}) {
    wrapper = mount(KpiSummary, { props: { summary: SUMMARY, ...props } });
    return wrapper;
  }

  function card(key) {
    return wrapper.get(`[data-testid="kpi-${key}"]`);
  }

  afterEach(() => {
    wrapper?.unmount();
    wrapper = undefined;
  });

  it('shows each board-wide figure with a plain label', () => {
    mountSummary();

    expect(card('active').text()).toContain('Active orders');
    expect(card('active').text()).toContain('1,180');
    expect(card('in_progress').text()).toContain('400');
    expect(card('pending').text()).toContain('700');
    expect(card('overdue').text()).toContain('3');
    expect(card('average').text()).toMatch(/57\s+out of 100/);
    expect(wrapper.text()).toContain("Search and filters don't change them.");
  });

  it('flags overdue orders in words as well as colour', () => {
    mountSummary();
    expect(card('overdue').classes()).toContain('kpi-card--danger');
    expect(card('overdue').text()).toContain('Needs attention');
  });

  it('shows a calm overdue card when nothing is late', () => {
    mountSummary({ summary: { ...SUMMARY, overdueCount: 0 } });
    expect(card('overdue').classes()).not.toContain('kpi-card--danger');
    expect(card('overdue').text()).toContain('Nothing is late');
  });

  it('makes the status and due-date cards clickable, but not the average', () => {
    mountSummary();

    for (const key of ['active', 'in_progress', 'pending', 'overdue', 'due_soon']) {
      expect(card(key).element.tagName, key).toBe('BUTTON');
    }
    expect(card('average').element.tagName).not.toBe('BUTTON');
  });

  it('counts the active orders due within the next 7 days', () => {
    mountSummary();

    expect(card('due_soon').text()).toContain('Due within 7 days');
    expect(card('due_soon').text()).toContain('12');
  });

  it.each([
    ['overdue', 'overdue'],
    ['due_soon', 'due_soon'],
  ])('asks for the %s orders when its card is chosen', async (key, due) => {
    mountSummary();

    await card(key).trigger('click');

    expect(wrapper.emitted('filter-due')).toEqual([[due]]);
    expect(wrapper.emitted('filter-statuses')).toBeUndefined();
  });

  it('marks the due-date card that matches the filter and clears it on a second click', async () => {
    mountSummary({ selectedDue: 'overdue' });

    expect(card('overdue').classes()).toContain('kpi-card--selected');
    expect(card('overdue').text()).toContain('Show all orders');
    expect(card('due_soon').classes()).not.toContain('kpi-card--selected');

    await card('overdue').trigger('click');

    expect(wrapper.emitted('filter-due')).toEqual([['all']]);
  });

  it.each([
    ['active', ['pending', 'in_progress', 'on_hold']],
    ['in_progress', ['in_progress']],
    ['pending', ['pending']],
  ])('asks for the %s orders when its card is chosen', async (key, statuses) => {
    mountSummary();

    await card(key).trigger('click');

    expect(wrapper.emitted('filter-statuses')).toEqual([[statuses]]);
  });

  it('marks the card that matches the current filter and clears it on a second click', async () => {
    mountSummary({ selectedStatuses: ['on_hold', 'pending', 'in_progress'] });

    expect(card('active').classes()).toContain('kpi-card--selected');
    expect(card('active').text()).toContain('Show all orders');
    expect(card('pending').classes()).not.toContain('kpi-card--selected');
    expect(card('pending').text()).toContain('Show these orders');

    await card('active').trigger('click');

    expect(wrapper.emitted('filter-statuses')).toEqual([[[]]]);
  });
});
