import { afterEach, describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import StatusFilter from '../src/components/StatusFilter.vue';

const COUNTS = { pending: 4, in_progress: 3, on_hold: 1, completed: 7, cancelled: 0 };

describe('StatusFilter.vue', () => {
  let wrapper;

  function mountFilter(props = {}, options = {}) {
    wrapper = mount(StatusFilter, {
      props: { selected: [], counts: COUNTS, ...props },
      ...options,
    });
    return wrapper;
  }

  function trigger() {
    return wrapper.get('[data-testid="status-filter-trigger"]');
  }

  function panel() {
    return wrapper.find('[data-testid="status-filter-panel"]');
  }

  async function openPanel() {
    await trigger().trigger('click');
  }

  afterEach(() => {
    wrapper?.unmount();
    wrapper = undefined;
  });

  it('shows "All Statuses" and starts collapsed when nothing is selected', () => {
    mountFilter();

    expect(trigger().text()).toContain('Status filter:');
    expect(trigger().text()).toContain('All Statuses');
    expect(trigger().attributes('aria-expanded')).toBe('false');
    expect(panel().exists()).toBe(false);
  });

  it('summarizes the current selection on the trigger', async () => {
    mountFilter({ selected: ['on_hold'] });
    expect(trigger().text()).toContain('On Hold');

    await wrapper.setProps({ selected: ['on_hold', 'pending'] });
    expect(trigger().text()).toContain('Pending, On Hold');

    await wrapper.setProps({ selected: ['pending', 'completed', 'cancelled'] });
    expect(trigger().text()).toContain('3 Statuses');

    await wrapper.setProps({ selected: ['on_hold', 'pending', 'in_progress'] });
    expect(trigger().text()).toContain('Active Statuses');
  });

  it('opens a panel with a checkbox and an order count for every status', async () => {
    mountFilter({ selected: ['pending', 'completed'] });

    await openPanel();

    expect(trigger().attributes('aria-expanded')).toBe('true');
    expect(panel().attributes('id')).toBe(trigger().attributes('aria-controls'));

    const checkboxes = panel().findAll('input[type="checkbox"]');
    expect(checkboxes).toHaveLength(5);
    expect(checkboxes.map((box) => box.element.value)).toEqual([
      'pending',
      'in_progress',
      'on_hold',
      'completed',
      'cancelled',
    ]);
    expect(checkboxes.map((box) => box.element.checked)).toEqual([true, false, false, true, false]);

    const pendingOption = wrapper.get('[data-testid="status-option-pending"]');
    expect(pendingOption.text()).toContain('Pending');
    expect(pendingOption.text()).toContain('4');
    expect(wrapper.get('[data-testid="status-option-cancelled"]').text()).toContain('0 orders');
    expect(wrapper.get('[data-testid="status-option-on_hold"]').text()).toMatch(/1 order$/);
  });

  it('formats large order counts with thousands separators, like the KPI cards', async () => {
    mountFilter({ counts: { ...COUNTS, pending: 1667 } });

    await openPanel();

    expect(wrapper.get('[data-testid="status-option-pending"]').text()).toContain('1,667 orders');
  });

  it('emits the selection with a status added or removed when its checkbox changes', async () => {
    mountFilter({ selected: ['on_hold'] });
    await openPanel();

    await wrapper.get('[data-testid="status-option-pending"] input').setValue(true);
    await wrapper.get('[data-testid="status-option-on_hold"] input').setValue(false);

    expect(wrapper.emitted('change')).toEqual([[['on_hold', 'pending']], [[]]]);
  });

  it('keeps each checkbox showing the selected prop until the parent passes a new selection', async () => {
    mountFilter({ selected: [] });
    await openPanel();
    const checkbox = wrapper.get('[data-testid="status-option-pending"] input');

    await checkbox.setValue(true);
    expect(wrapper.emitted('change')).toEqual([[['pending']]]);
    expect(checkbox.element.checked).toBe(false);

    await wrapper.setProps({ selected: ['pending'] });
    expect(checkbox.element.checked).toBe(true);
  });

  it('emits an empty selection for "All" and the open statuses for "Active only"', async () => {
    mountFilter({ selected: ['completed'] });
    await openPanel();

    await wrapper.get('[data-testid="status-filter-all"]').trigger('click');
    await wrapper.get('[data-testid="status-filter-active"]').trigger('click');

    expect(wrapper.emitted('change')).toEqual([[[]], [['pending', 'in_progress', 'on_hold']]]);
    expect(panel().exists()).toBe(true);
  });

  it('closes on Escape and returns focus to the trigger', async () => {
    mountFilter({}, { attachTo: document.body });
    await openPanel();
    const checkbox = wrapper.get('[data-testid="status-option-pending"] input');
    checkbox.element.focus();

    await checkbox.trigger('keydown', { key: 'Escape' });

    expect(panel().exists()).toBe(false);
    expect(trigger().attributes('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(trigger().element);
  });

  it('closes when the pointer goes down outside, but not inside', async () => {
    mountFilter({}, { attachTo: document.body });
    await openPanel();

    const checkbox = wrapper.get('[data-testid="status-option-pending"] input').element;
    checkbox.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    await wrapper.vm.$nextTick();
    expect(panel().exists()).toBe(true);

    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    await wrapper.vm.$nextTick();
    expect(panel().exists()).toBe(false);
  });

  it('closes when keyboard focus moves outside the dropdown', async () => {
    const outsideButton = document.createElement('button');
    document.body.appendChild(outsideButton);
    mountFilter({}, { attachTo: document.body });
    await openPanel();

    await wrapper
      .get('[data-testid="status-option-pending"] input')
      .trigger('focusout', { relatedTarget: outsideButton });

    expect(panel().exists()).toBe(false);
    outsideButton.remove();
  });

  it('stays open when focus leaves to nowhere, such as the window losing focus', async () => {
    mountFilter({}, { attachTo: document.body });
    await openPanel();

    await wrapper
      .get('[data-testid="status-option-pending"] input')
      .trigger('focusout', { relatedTarget: null });

    expect(panel().exists()).toBe(true);
  });
});
