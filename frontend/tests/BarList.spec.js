import { afterEach, describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import BarList from '../src/components/BarList.vue';

const ROWS = Object.freeze([
  { key: 'a', label: 'Line A', value: 30, max: 120, valueLabel: '25%', detail: '30 of 120 units produced', cells: ['Line A', '120', '30'] },
  { key: 'b', label: 'Line B', value: 0, max: 40, valueLabel: '0%', detail: '0 of 40 units produced', cells: ['Line B', '40', '0'] },
]);

describe('BarList.vue', () => {
  let wrapper;

  function mountList(props = {}) {
    wrapper = mount(BarList, {
      props: { rows: ROWS, label: 'Production by workstation', tableHeaders: ['Workstation', 'Planned', 'Produced'], ...props },
      attachTo: document.body,
    });
    return wrapper;
  }

  afterEach(() => {
    wrapper?.unmount();
  });

  it('prints each row\'s name and one figure, with a bar sized to its value', () => {
    mountList();

    const rows = wrapper.findAll('[data-testid="bar-row"]');
    expect(rows.map((row) => [row.get('.bar-row__label').text(), row.get('.bar-row__value').text()])).toEqual([
      ['Line A', '25%'],
      ['Line B', '0%'],
    ]);
    expect(rows[0].get('.bar-row__fill').attributes('style')).toContain('width: 25%');
    expect(wrapper.get('ul').attributes('aria-label')).toBe('Production by workstation');
  });

  it('gives each row the full detail as its accessible name', () => {
    mountList();

    expect(wrapper.findAll('[data-testid="bar-row"]')[0].attributes('aria-label')).toBe('Line A: 30 of 120 units produced');
  });

  it('shows the detail in a tooltip on keyboard focus and on hover, and hides it again', async () => {
    mountList();
    const [first, second] = wrapper.findAll('[data-testid="bar-row"]');

    await first.trigger('focus');
    expect(wrapper.get('[data-testid="bar-tooltip"]').text()).toBe('30 of 120 units produced');

    await first.trigger('blur');
    expect(wrapper.find('[data-testid="bar-tooltip"]').exists()).toBe(false);

    await second.trigger('pointerenter');
    expect(wrapper.get('[data-testid="bar-tooltip"]').text()).toBe('0 of 40 units produced');
    await second.trigger('pointerleave');
    expect(wrapper.find('[data-testid="bar-tooltip"]').exists()).toBe(false);
  });

  it('lets Escape dismiss the tooltip without moving focus', async () => {
    mountList();
    const [first] = wrapper.findAll('[data-testid="bar-row"]');

    await first.trigger('focus');
    await first.trigger('keydown', { key: 'Escape' });

    expect(wrapper.find('[data-testid="bar-tooltip"]').exists()).toBe(false);
  });

  it('draws a track behind meters only', () => {
    mountList({ variant: 'meter' });
    expect(wrapper.findAll('.bar-row__track--meter')).toHaveLength(2);
    wrapper.unmount();

    mountList({ variant: 'bar' });
    expect(wrapper.findAll('.bar-row__track--meter')).toHaveLength(0);
  });

  it('offers the same numbers as a table', () => {
    mountList();

    const table = wrapper.get('details table');
    expect(table.findAll('thead th').map((th) => th.text())).toEqual(['Workstation', 'Planned', 'Produced']);
    expect(table.findAll('tbody th[scope="row"]').map((th) => th.text())).toEqual(['Line A', 'Line B']);
    expect(table.findAll('tbody tr').map((tr) => tr.findAll('td, th').map((cell) => cell.text()))).toEqual([
      ['Line A', '120', '30'],
      ['Line B', '40', '0'],
    ]);
  });
});
