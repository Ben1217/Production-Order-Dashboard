import { afterEach, describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import OrderToolbar from '../src/components/OrderToolbar.vue';

describe('OrderToolbar.vue', () => {
  let wrapper;

  function mountToolbar(props = {}) {
    wrapper = mount(OrderToolbar, { props, attachTo: document.body });
    return wrapper;
  }

  function labelFor(control) {
    return wrapper.get(`label[for="${control.attributes('id')}"]`).text();
  }

  afterEach(() => {
    wrapper?.unmount();
    wrapper = undefined;
  });

  it('gives the search box and priority filter visible labels', () => {
    mountToolbar();

    expect(labelFor(wrapper.get('[data-testid="order-search"]'))).toBe('Search orders');
    expect(labelFor(wrapper.get('[data-testid="priority-filter"]'))).toBe('Planner priority');
  });

  it('shows the current filter values', () => {
    mountToolbar({ search: 'gear', priorityTier: 'urgent', statuses: ['pending'] });

    expect(wrapper.get('[data-testid="order-search"]').element.value).toBe('gear');
    expect(wrapper.get('[data-testid="priority-filter"]').element.value).toBe('urgent');
    expect(wrapper.get('[data-testid="status-filter-trigger"]').text()).toContain('Pending');
  });

  it('passes on what the user types or picks', async () => {
    mountToolbar();

    await wrapper.get('[data-testid="order-search"]').setValue('bracket');
    await wrapper.get('[data-testid="priority-filter"]').setValue('high');
    await wrapper.get('[data-testid="status-filter-trigger"]').trigger('click');
    await wrapper.get('[data-testid="status-filter-active"]').trigger('click');

    expect(wrapper.emitted('search')).toEqual([['bracket']]);
    expect(wrapper.emitted('priority-tier')).toEqual([['high']]);
    expect(wrapper.emitted('statuses')).toEqual([[['pending', 'in_progress', 'on_hold']]]);
  });

  it('offers "All" plus every planner priority', () => {
    mountToolbar();

    const options = wrapper.findAll('[data-testid="priority-filter"] option').map((option) => option.text());
    expect(options).toEqual(['All', 'Urgent', 'High', 'Normal', 'Low']);
  });

  describe('due-date filter', () => {
    function dueSelect() {
      return wrapper.get('[data-testid="due-filter"]');
    }

    it('has a visible label and offers any date, overdue, or due within 7 days', () => {
      mountToolbar();

      expect(labelFor(dueSelect())).toBe('Due date');
      expect(dueSelect().findAll('option').map((option) => [option.element.value, option.text()])).toEqual([
        ['all', 'Any due date'],
        ['overdue', 'Overdue'],
        ['due_soon', 'Due within 7 days'],
      ]);
    });

    it('shows the current choice and passes on a new one', async () => {
      mountToolbar({ due: 'overdue' });
      expect(dueSelect().element.value).toBe('overdue');

      await dueSelect().setValue('due_soon');

      expect(wrapper.emitted('due')).toEqual([['due_soon']]);
    });
  });
});
