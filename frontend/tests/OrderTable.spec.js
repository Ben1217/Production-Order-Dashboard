import { afterEach, describe, expect, it, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import OrderTable from '../src/components/OrderTable.vue';

const sampleOrders = [
  {
    id: 1,
    order_number: 'PO-2026-1001',
    product_name: 'CNC Aluminum Motor Housing',
    sku: 'SKU-CNC-401',
    quantity: 1200,
    workstation: 'Line A - 5-Axis CNC',
    priority_tier: 'urgent',
    priority_score: 96,
    priority_band: 'critical',
    status: 'pending',
    due_date: '2026-12-01',
    days_until_due: -1,
    is_overdue: true,
    notes: 'Expedite anodized batch',
    allowed_transitions: ['in_progress', 'on_hold', 'cancelled'],
    primary_next_status: 'in_progress',
  },
  {
    id: 2,
    order_number: 'PO-2026-1002',
    product_name: 'Stainless Gearbox Flange',
    sku: 'SKU-MLD-309',
    quantity: 180,
    workstation: 'Assembly Bay 2',
    priority_tier: 'normal',
    priority_score: 54,
    priority_band: 'medium',
    status: 'in_progress',
    due_date: '2026-12-05',
    days_until_due: 3,
    is_overdue: false,
    notes: '',
    allowed_transitions: ['on_hold', 'completed', 'cancelled'],
    primary_next_status: 'completed',
  },
  {
    id: 3,
    order_number: 'PO-2026-1003',
    product_name: 'Thermal Copper Heat Spreader',
    sku: 'SKU-THM-607',
    quantity: 150,
    workstation: 'Line C - Stamping',
    priority_tier: 'high',
    priority_score: 0,
    priority_band: 'none',
    status: 'completed',
    due_date: '2026-11-30',
    days_until_due: -2,
    is_overdue: false,
    notes: '',
    allowed_transitions: [],
    primary_next_status: null,
  },
  {
    id: 4,
    order_number: 'PO-2026-1004',
    product_name: 'Brass Valve Body',
    sku: 'SKU-BRS-112',
    quantity: 40,
    workstation: 'Line B - Swiss Lathe',
    priority_tier: 'low',
    priority_score: 1,
    priority_band: 'low',
    status: 'on_hold',
    due_date: '2026-12-20',
    days_until_due: 18,
    is_overdue: false,
    notes: '',
    allowed_transitions: ['in_progress', 'cancelled'],
    primary_next_status: 'in_progress',
  },
];

function mountTable(props = {}) {
  return mount(OrderTable, { props: { orders: sampleOrders, ...props } });
}

function rowsOf(wrapper) {
  return wrapper.findAll('[data-testid="order-row"]');
}

function headerFor(wrapper, label) {
  return wrapper.findAll('th').find((th) => th.text().includes(label));
}

describe('OrderTable.vue', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('list states', () => {
    it('shows a loading message while the first page loads', () => {
      const wrapper = mountTable({ orders: [], loading: true });

      expect(wrapper.get('[data-testid="loading-orders"]').text()).toContain(
        'Loading production orders',
      );
    });

    it('explains an empty board and points to the New order button', () => {
      const wrapper = mountTable({ orders: [] });

      expect(wrapper.get('[data-testid="empty-orders"]').text()).toContain('No production orders yet');
    });

    it('offers to reset filters when nothing matches them', async () => {
      const wrapper = mountTable({ orders: [], hasActiveFilters: true });

      const emptyState = wrapper.get('[data-testid="empty-orders"]');
      expect(emptyState.text()).toContain('No production orders match your filters');
      await emptyState.get('button').trigger('click');

      expect(wrapper.emitted('reset-filters')).toHaveLength(1);
    });

    it('shows a load failure with a retry button instead of an empty-state message', async () => {
      const wrapper = mountTable({ orders: [], loadError: 'Unable to reach the server.' });

      const errorState = wrapper.get('[data-testid="orders-load-error"]');
      expect(errorState.attributes('role')).toBe('alert');
      expect(errorState.text()).toContain('Unable to reach the server.');
      expect(wrapper.find('[data-testid="empty-orders"]').exists()).toBe(false);

      await errorState.get('button').trigger('click');
      expect(wrapper.emitted('retry')).toHaveLength(1);
    });

    it('keeps showing loaded rows when a later refresh fails', () => {
      const wrapper = mountTable({ loadError: 'Unable to reach the server.' });

      expect(rowsOf(wrapper)).toHaveLength(4);
      expect(wrapper.find('[data-testid="orders-load-error"]').exists()).toBe(false);
    });

    it('marks the table busy while a page is loading', () => {
      const wrapper = mountTable({ loading: true });

      expect(wrapper.get('.table-card').attributes('aria-busy')).toBe('true');
    });
  });

  describe('rows', () => {
    it('renders order details, priority scores, overdue hints, and status badges', () => {
      const rows = rowsOf(mountTable());

      expect(rows[0].text()).toContain('PO-2026-1001');
      expect(rows[0].text()).toContain('CNC Aluminum Motor Housing');
      expect(rows[0].text()).toContain('1,200');
      expect(rows[0].text()).toContain('96');
      expect(rows[0].text()).toContain('1d overdue');
      expect(rows[0].get('[data-testid="status-badge"]').text()).toBe('Pending');

      expect(rows[1].get('[data-testid="status-badge"]').text()).toBe('In Progress');
      expect(rows[2].get('[data-testid="status-badge"]').text()).toBe('Completed');
    });

    it('labels the first column Order ID, as in the brief', () => {
      const wrapper = mountTable();

      expect(wrapper.findAll('th')[0].text()).toContain('Order ID');
    });

    it('shows each priority score with its level in words, not by colour alone', () => {
      const rows = rowsOf(mountTable());

      expect(rows.map((row) => row.get('[data-testid="priority-score"]').text())).toEqual(['96', '54', '0', '1']);
      expect(rows.map((row) => row.get('[data-testid="priority-level"]').text())).toEqual([
        'Critical',
        'Medium',
        'None',
        'Low',
      ]);
    });

    it('shows the planner-set tier separately from the computed level', () => {
      const rows = rowsOf(mountTable());

      expect(rows[0].get('[data-testid="priority-tier"]').text()).toBe('Urgent tier');
      expect(rows[1].get('[data-testid="priority-tier"]').text()).toBe('Normal tier');
    });

    it('says Unassigned for an order without a workstation and leaves out an empty SKU', () => {
      const order = { ...sampleOrders[0], id: 9, sku: '', workstation: '' };
      const [row] = rowsOf(mountTable({ orders: [order] }));

      expect(row.get('[data-testid="workstation"]').text()).toBe('Unassigned');
      expect(row.find('.sku-tag').exists()).toBe(false);
    });
  });

  describe('sorting', () => {
    it('marks only the sorted column with aria-sort and describes the sort in the caption', () => {
      const wrapper = mountTable({ sortBy: 'due_date', sortDir: 'asc' });

      expect(headerFor(wrapper, 'Due Date').attributes('aria-sort')).toBe('ascending');
      expect(headerFor(wrapper, 'Priority').attributes('aria-sort')).toBeUndefined();
      expect(wrapper.get('caption').text()).toBe('Production orders, sorted by due date, ascending');
    });

    it('emits sort-change with the column key', async () => {
      const wrapper = mountTable();

      const dueSortBtn = wrapper.findAll('button.sort-btn').find((b) => b.text().includes('Due Date'));
      await dueSortBtn.trigger('click');

      expect(wrapper.emitted('sort-change')).toEqual([['due_date']]);
    });
  });

  describe('status actions', () => {
    it('labels the primary action from the next status the API reports', () => {
      const rows = rowsOf(mountTable());

      expect(rows[0].get('[data-testid="primary-status-btn"]').text()).toBe('Start');
      expect(rows[1].get('[data-testid="primary-status-btn"]').text()).toBe('Complete');
      expect(rows[3].get('[data-testid="primary-status-btn"]').text()).toBe('Resume');
    });

    it('reports each transition with the order id and target status', async () => {
      const wrapper = mountTable();
      const rows = rowsOf(wrapper);

      await rows[0].get('[data-testid="primary-status-btn"]').trigger('click');
      await rows[1].get('[data-testid="primary-status-btn"]').trigger('click');
      await rows[1].get('[data-testid="hold-status-btn"]').trigger('click');
      await rows[3].get('[data-testid="primary-status-btn"]').trigger('click');

      expect(wrapper.emitted('transition-status')).toEqual([
        [{ id: 1, status: 'in_progress' }],
        [{ id: 2, status: 'completed' }],
        [{ id: 2, status: 'on_hold' }],
        [{ id: 4, status: 'in_progress' }],
      ]);
    });

    it('offers Hold only where the API allows it', () => {
      const rows = rowsOf(mountTable());

      expect(rows[0].find('[data-testid="hold-status-btn"]').exists()).toBe(true);
      expect(rows[3].find('[data-testid="hold-status-btn"]').exists()).toBe(false);
    });

    it('names each action after its order for screen-reader users', () => {
      const row = rowsOf(mountTable())[0];

      expect(row.get('[data-testid="primary-status-btn"]').attributes('aria-label')).toBe(
        'Start order PO-2026-1001',
      );
      expect(row.get('[data-testid="hold-status-btn"]').attributes('aria-label')).toBe(
        'Hold order PO-2026-1001',
      );
      expect(row.get('[data-testid="cancel-status-btn"]').attributes('aria-label')).toBe(
        'Cancel order PO-2026-1001',
      );
      expect(row.get('[data-testid="delete-order-btn"]').attributes('aria-label')).toBe(
        'Delete order PO-2026-1001',
      );
    });

    it('cancels an order only after the user confirms', async () => {
      const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
      const wrapper = mountTable();
      const cancelBtn = rowsOf(wrapper)[0].get('[data-testid="cancel-status-btn"]');

      await cancelBtn.trigger('click');
      expect(wrapper.emitted('transition-status')).toBeUndefined();

      await cancelBtn.trigger('click');
      expect(confirmSpy).toHaveBeenCalledWith(expect.stringContaining('Cancel order PO-2026-1001?'));
      expect(wrapper.emitted('transition-status')).toEqual([[{ id: 1, status: 'cancelled' }]]);
    });

    it('disables status actions for terminal orders and rows currently updating', () => {
      const rows = rowsOf(mountTable({ updatingIds: [1] }));

      expect(rows[0].get('[data-testid="primary-status-btn"]').attributes('disabled')).toBeDefined();
      expect(rows[0].get('[data-testid="hold-status-btn"]').attributes('disabled')).toBeDefined();
      expect(rows[0].get('[data-testid="cancel-status-btn"]').attributes('disabled')).toBeDefined();
      expect(rows[0].get('[data-testid="delete-order-btn"]').attributes('disabled')).toBeDefined();

      const terminalBtn = rows[2].get('[data-testid="primary-status-btn"]');
      expect(terminalBtn.text()).toBe('Done');
      expect(terminalBtn.attributes('disabled')).toBeDefined();
      expect(rows[2].find('[data-testid="hold-status-btn"]').exists()).toBe(false);
      expect(rows[2].find('[data-testid="cancel-status-btn"]').exists()).toBe(false);
    });
  });

  describe('delete', () => {
    it('deletes an order only after the user confirms', async () => {
      const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
      const wrapper = mountTable();
      const deleteBtn = rowsOf(wrapper)[1].get('[data-testid="delete-order-btn"]');

      await deleteBtn.trigger('click');
      expect(wrapper.emitted('delete-order')).toBeUndefined();

      await deleteBtn.trigger('click');
      expect(confirmSpy).toHaveBeenLastCalledWith(
        'Delete order PO-2026-1002? This cannot be undone.',
      );
      expect(wrapper.emitted('delete-order')).toEqual([[2]]);
    });
  });
});
