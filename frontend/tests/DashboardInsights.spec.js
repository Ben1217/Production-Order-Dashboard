import { afterEach, describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import DashboardInsights from '../src/components/DashboardInsights.vue';

function buildSummary(overrides = {}) {
  return {
    total: 50,
    byStatus: { pending: 10, in_progress: 20, on_hold: 5, completed: 12, cancelled: 3 },
    attention: {
      count: 3,
      orders: [
        {
          id: 4,
          order_number: 'PO-4',
          product_name: 'Gear Hub',
          status: 'in_progress',
          due_date: '2026-12-01',
          days_until_due: -1,
          priority_score: 100,
          priority_band: 'critical',
          progress_percent: 40,
          reasons: ['overdue', 'critical'],
        },
        {
          id: 9,
          order_number: 'PO-9',
          product_name: 'Bracket',
          status: 'on_hold',
          due_date: '2026-12-08',
          days_until_due: 6,
          priority_score: 30,
          priority_band: 'low',
          progress_percent: 25,
          reasons: ['on_hold'],
        },
      ],
    },
    production: {
      plannedUnits: 4500,
      completedUnits: 1230,
      remainingUnits: 3270,
      completionPercent: 27,
      byWorkstation: [
        { workstation: 'Line A', plannedUnits: 2000, completedUnits: 1000, orderCount: 8 },
        { workstation: '', plannedUnits: 1000, completedUnits: 30, orderCount: 2 },
        { workstation: 'Line B', plannedUnits: 500, completedUnits: 100, orderCount: 3 },
        { workstation: 'Line C', plannedUnits: 400, completedUnits: 50, orderCount: 1 },
        { workstation: 'Line D', plannedUnits: 300, completedUnits: 30, orderCount: 1 },
        { workstation: 'Line E', plannedUnits: 200, completedUnits: 20, orderCount: 1 },
        { workstation: 'Line F', plannedUnits: 100, completedUnits: 0, orderCount: 1 },
      ],
    },
    ...overrides,
  };
}

describe('DashboardInsights.vue', () => {
  let wrapper;

  function mountInsights(summary = buildSummary()) {
    wrapper = mount(DashboardInsights, { props: { summary } });
    return wrapper;
  }

  function section(testId) {
    return wrapper.get(`[data-testid="${testId}"]`);
  }

  afterEach(() => {
    wrapper?.unmount();
  });

  describe('orders needing attention', () => {
    it('counts them and lists the most urgent with the reasons in words', () => {
      mountInsights();

      const attention = section('attention');
      expect(attention.get('h3').text()).toBe('Needs attention (3)');
      const items = attention.findAll('[data-testid="attention-item"]');
      expect(items).toHaveLength(2);
      expect(items[0].get('button').text()).toBe('PO-4');
      expect(items[0].findAll('.reason').map((reason) => reason.text())).toEqual(['Overdue', 'Critical priority']);
      expect(items[0].text()).toContain('1 day overdue');
      expect(items[1].findAll('.reason').map((reason) => reason.text())).toEqual(['On hold']);
      expect(attention.text()).toContain('Showing the 2 most urgent of 3.');
    });

    it('opens an order from the list', async () => {
      mountInsights();

      await section('attention').findAll('[data-testid="attention-item"] button')[1].trigger('click');

      expect(wrapper.emitted('open-order')).toEqual([[9]]);
    });

    it('says when nothing needs attention', () => {
      mountInsights(buildSummary({ attention: { count: 0, orders: [] } }));

      expect(section('attention').text()).toContain('Nothing is overdue, on hold or critical.');
    });
  });

  describe('orders by status', () => {
    it('shows every status in lifecycle order with its count, and its share on demand', () => {
      mountInsights();

      const rows = section('status-chart').findAll('[data-testid="bar-row"]');
      expect(rows.map((row) => [row.get('.bar-row__label').text(), row.get('.bar-row__value').text()])).toEqual([
        ['Pending', '10'],
        ['In Progress', '20'],
        ['On Hold', '5'],
        ['Completed', '12'],
        ['Cancelled', '3'],
      ]);
      expect(rows[1].attributes('aria-label')).toBe('In Progress: 20 orders, 40% of all 50');
    });
  });

  describe('planned versus produced', () => {
    it('leads with the share of planned units produced', () => {
      mountInsights();

      const production = section('production');
      expect(production.get('[data-testid="production-percent"]').text()).toBe('27%');
      expect(production.text()).toContain('1,230 of 4,500 units produced');
      expect(production.text()).toContain('3,270 still to make');
    });

    it('lists the busiest workstations and folds the rest into one row', () => {
      mountInsights();

      const rows = section('production').findAll('[data-testid="bar-row"]');
      expect(rows.map((row) => [row.get('.bar-row__label').text(), row.get('.bar-row__value').text()])).toEqual([
        ['Line A', '50%'],
        ['Unassigned', '3%'],
        ['Line B', '20%'],
        ['Line C', '12%'],
        ['Line D', '10%'],
        ['2 other workstations', '6%'],
      ]);
      expect(rows[0].attributes('aria-label')).toBe('Line A: 1,000 of 2,000 units produced, 8 orders');
    });

    it('explains an empty board instead of drawing empty bars', () => {
      mountInsights(
        buildSummary({
          production: { plannedUnits: 0, completedUnits: 0, remainingUnits: 0, completionPercent: 0, byWorkstation: [] },
        }),
      );

      expect(section('production').text()).toContain('No active or finished orders to measure yet.');
      expect(section('production').findAll('[data-testid="bar-row"]')).toHaveLength(0);
    });
  });
});
