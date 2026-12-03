import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import OrderTable from '../src/components/OrderTable.vue';

const sampleOrders = [
  {
    id: 1,
    order_number: 'PO-2026-1001',
    product_name: 'CNC Aluminum Motor Housing',
    sku: 'SKU-CNC-401',
    quantity: 120,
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
  },
];

describe('OrderTable.vue', () => {
  it('renders loading and empty states appropriately', () => {
    const loadingWrapper = mount(OrderTable, {
      props: { orders: [], loading: true },
    });
    expect(loadingWrapper.get('[data-testid="loading-orders"]').text()).toContain(
      'Loading production orders',
    );

    const emptyWrapper = mount(OrderTable, {
      props: { orders: [], loading: false },
    });
    expect(emptyWrapper.get('[data-testid="empty-orders"]').text()).toContain(
      'No production orders match',
    );
  });

  it('renders order details, priority scores, overdue hints, and status badges', () => {
    const wrapper = mount(OrderTable, {
      props: { orders: sampleOrders },
    });

    const rows = wrapper.findAll('[data-testid="order-row"]');
    expect(rows).toHaveLength(3);

    expect(rows[0].text()).toContain('PO-2026-1001');
    expect(rows[0].text()).toContain('CNC Aluminum Motor Housing');
    expect(rows[0].text()).toContain('96');
    expect(rows[0].text()).toContain('1d overdue');
    expect(rows[0].get('[data-testid="status-badge"]').text()).toBe('Pending');

    expect(rows[1].get('[data-testid="status-badge"]').text()).toBe('In Progress');
    expect(rows[2].get('[data-testid="status-badge"]').text()).toBe('Completed');
  });

  it('emits transition-status when StatusToggleButton buttons are clicked', async () => {
    const wrapper = mount(OrderTable, {
      props: { orders: sampleOrders },
    });

    const rows = wrapper.findAll('[data-testid="order-row"]');

    // Row 0 (pending) -> Start -> in_progress
    const startBtn = rows[0].get('[data-testid="primary-status-btn"]');
    expect(startBtn.text()).toBe('Start');
    await startBtn.trigger('click');

    // Row 1 (in_progress) -> Complete -> completed, Hold -> on_hold
    const completeBtn = rows[1].get('[data-testid="primary-status-btn"]');
    expect(completeBtn.text()).toBe('Complete');
    await completeBtn.trigger('click');

    const holdBtn = rows[1].get('[data-testid="hold-status-btn"]');
    await holdBtn.trigger('click');

    expect(wrapper.emitted('transition-status')).toEqual([
      [{ id: 1, status: 'in_progress' }],
      [{ id: 2, status: 'completed' }],
      [{ id: 2, status: 'on_hold' }],
    ]);
  });

  it('disables status actions for terminal orders and rows currently updating', async () => {
    const wrapper = mount(OrderTable, {
      props: {
        orders: sampleOrders,
        updatingIds: [1],
      },
    });

    const rows = wrapper.findAll('[data-testid="order-row"]');

    // Row 0 is updating -> primary, hold, cancel, delete buttons disabled
    expect(rows[0].get('[data-testid="primary-status-btn"]').attributes('disabled')).toBeDefined();
    expect(rows[0].get('[data-testid="hold-status-btn"]').attributes('disabled')).toBeDefined();
    expect(rows[0].get('[data-testid="delete-order-btn"]').attributes('disabled')).toBeDefined();

    // Row 2 is completed -> primary button disabled with label Done, no hold/cancel buttons
    const terminalBtn = rows[2].get('[data-testid="primary-status-btn"]');
    expect(terminalBtn.text()).toBe('Done');
    expect(terminalBtn.attributes('disabled')).toBeDefined();
    expect(rows[2].find('[data-testid="hold-status-btn"]').exists()).toBe(false);
    expect(rows[2].find('[data-testid="cancel-status-btn"]').exists()).toBe(false);
  });

  it('emits delete-order and sort-change events', async () => {
    const wrapper = mount(OrderTable, {
      props: { orders: sampleOrders },
    });

    const rows = wrapper.findAll('[data-testid="order-row"]');
    await rows[1].get('[data-testid="delete-order-btn"]').trigger('click');
    expect(wrapper.emitted('delete-order')).toEqual([[2]]);

    const dueSortBtn = wrapper.findAll('button.sort-btn').find((b) => b.text().includes('Due Date'));
    await dueSortBtn.trigger('click');
    expect(wrapper.emitted('sort-change')).toEqual([['due_date']]);
  });
});
