import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';

vi.mock('../src/api/ordersApi.js', () => ({
  listOrders: vi.fn(),
  getOrder: vi.fn(),
  getOrderActivity: vi.fn(),
  updateOrder: vi.fn(),
}));

import * as ordersApi from '../src/api/ordersApi.js';
import OrderDetailPanel from '../src/components/OrderDetailPanel.vue';
import { useOrderDetailStore } from '../src/stores/orderDetail.js';

const ORDER = Object.freeze({
  id: 7,
  order_number: 'PO-2026-1007',
  product_name: 'Gear Hub',
  sku: 'SKU-GEAR',
  quantity: 120,
  completed_quantity: 30,
  remaining_quantity: 90,
  progress_percent: 25,
  workstation: 'Assembly Bay 1',
  priority_tier: 'high',
  due_date: '2026-12-10',
  days_until_due: 8,
  is_overdue: false,
  status: 'in_progress',
  priority_score: 56,
  priority_band: 'medium',
  notes: 'Use jig B',
  started_at: '2026-12-01T08:00:00.000Z',
  completed_at: null,
  created_at: '2026-11-30T09:00:00.000Z',
  updated_at: '2026-12-01T08:00:00.000Z',
  priority_breakdown: {
    raw_score: 56,
    note: null,
    factors: [
      { factor: 'tier', label: 'Priority tier', points: 45, explanation: 'High tier adds 45 points.' },
      { factor: 'status', label: 'Status', points: 5, explanation: 'In progress adds 5 points.' },
    ],
  },
});

const HISTORY = Object.freeze([
  {
    id: 2,
    order_id: 7,
    event_type: 'status_changed',
    actor: 'planner',
    details: { from: 'pending', to: 'in_progress' },
    created_at: '2026-12-01T08:00:00.000Z',
  },
  {
    id: 1,
    order_id: 7,
    event_type: 'created',
    actor: 'planner',
    details: { order_number: 'PO-2026-1007', quantity: 120, priority_tier: 'high', due_date: '2026-12-10' },
    created_at: '2026-11-30T09:00:00.000Z',
  },
]);

function apiError(status, code, message, details = null) {
  return Object.assign(new Error(message), { status, code, details });
}

describe('OrderDetailPanel.vue', () => {
  let wrapper;
  let detail;

  async function openPanel(order = ORDER) {
    vi.mocked(ordersApi.getOrder).mockResolvedValue(order);
    detail = useOrderDetailStore();
    const opening = detail.open(order.id);
    wrapper = mount(OrderDetailPanel, { attachTo: document.body });
    await opening;
    await flushPromises();
    return wrapper;
  }

  function detailValue(term) {
    const terms = wrapper.findAll('dt');
    const index = terms.findIndex((dt) => dt.text() === term);
    if (index === -1) throw new Error(`No "${term}" in the details list`);
    return wrapper.findAll('dd')[index].text();
  }

  beforeEach(() => {
    setActivePinia(createPinia());
    vi.resetAllMocks();
    vi.mocked(ordersApi.listOrders).mockResolvedValue({ orders: [], summary: {}, pagination: { page: 1 } });
    vi.mocked(ordersApi.getOrderActivity).mockResolvedValue(HISTORY);
  });

  afterEach(() => {
    wrapper?.unmount();
    wrapper = undefined;
  });

  it('is a dialog named by the order it shows', async () => {
    await openPanel();

    const dialog = wrapper.get('dialog');
    const heading = wrapper.get(`[id="${dialog.attributes('aria-labelledby')}"]`);
    expect(heading.text()).toBe('Order PO-2026-1007');
    expect(wrapper.text()).toContain('Gear Hub');
  });

  it('shows every detail of the order', async () => {
    await openPanel();

    expect(detailValue('SKU')).toBe('SKU-GEAR');
    expect(detailValue('Workstation')).toBe('Assembly Bay 1');
    expect(detailValue('Planner priority')).toBe('High');
    expect(detailValue('Due date')).toBe('10 Dec 2026 · In 8 days');
    expect(detailValue('Priority score')).toBe('56 · Medium');
    expect(detailValue('Notes')).toBe('Use jig B');
    expect(detailValue('Completed')).toBe('Not yet');
  });

  it('shows production progress against the plan', async () => {
    await openPanel();

    expect(wrapper.get('[role="progressbar"]').attributes('aria-valuetext')).toBe('30 of 120 units (25%)');
    expect(wrapper.get('[data-testid="production-summary"]').text()).toBe('30 of 120 units produced · 90 still to make');
  });

  it('explains the priority score and shows the history', async () => {
    await openPanel();

    expect(wrapper.findAll('[data-testid="priority-factor"]')).toHaveLength(2);
    expect(wrapper.findAll('[data-testid="activity-item"]')).toHaveLength(2);
  });

  it('records produced units, then confirms and refreshes the history', async () => {
    await openPanel();
    vi.mocked(ordersApi.updateOrder).mockResolvedValue({ ...ORDER, completed_quantity: 45, remaining_quantity: 75 });

    await wrapper.get('input[name="completed_quantity"]').setValue('45');
    await wrapper.get('form.record-form').trigger('submit');
    await flushPromises();

    expect(ordersApi.updateOrder).toHaveBeenCalledWith(7, { completed_quantity: 45 });
    expect(ordersApi.getOrderActivity).toHaveBeenCalledTimes(2);
    expect(wrapper.get('[data-testid="panel-status"]').text()).toBe('Recorded 45 of 120 units.');
    expect(wrapper.get('[data-testid="production-summary"]').text()).toBe('45 of 120 units produced · 75 still to make');
  });

  it('shows why a production update was refused', async () => {
    await openPanel();
    vi.mocked(ordersApi.updateOrder).mockRejectedValue(
      apiError(409, 'ORDER_TERMINAL', 'Cannot modify order #7 while in terminal status "completed".'),
    );

    await wrapper.get('input[name="completed_quantity"]').setValue('45');
    await wrapper.get('form.record-form').trigger('submit');
    await flushPromises();

    expect(wrapper.get('.record-form [role="alert"]').text()).toBe(
      'Cannot modify order #7 while in terminal status "completed".',
    );
  });

  it('asks for the order to be started before production can be recorded', async () => {
    await openPanel({ ...ORDER, status: 'pending', started_at: null, completed_quantity: 0 });

    expect(wrapper.find('form.record-form').exists()).toBe(false);
    expect(wrapper.text()).toContain('Start the order to record produced units.');
  });

  it('keeps a finished order read-only', async () => {
    await openPanel({ ...ORDER, status: 'completed', completed_quantity: 120, completed_at: '2026-12-02T10:00:00.000Z' });

    expect(wrapper.find('form.record-form').exists()).toBe(false);
    expect(wrapper.find('[data-testid="edit-order"]').exists()).toBe(false);
    expect(wrapper.text()).toContain('Completed orders can no longer be changed.');
  });

  it('edits the details with the order form and saves only the changes', async () => {
    await openPanel();
    vi.mocked(ordersApi.updateOrder).mockResolvedValue({ ...ORDER, quantity: 150, remaining_quantity: 120 });

    await wrapper.get('[data-testid="edit-order"]').trigger('click');
    // The form sits in the "Details" section (h3), so its title is one level below.
    expect(wrapper.get('.order-form-card h4').text()).toBe('Edit order PO-2026-1007');
    expect(wrapper.findAll('h2').map((heading) => heading.text())).toEqual(['Order PO-2026-1007']);

    await wrapper.get('form.order-form [name="quantity"]').setValue('150');
    await wrapper.get('form.order-form').trigger('submit');
    await flushPromises();

    expect(ordersApi.updateOrder).toHaveBeenCalledWith(7, { quantity: 150 });
    expect(wrapper.find('form.order-form').exists()).toBe(false);
    expect(wrapper.get('[data-testid="panel-status"]').text()).toBe('Changes saved.');
  });

  it('keeps the edit form open with the reason when a save is refused', async () => {
    await openPanel();
    vi.mocked(ordersApi.updateOrder).mockRejectedValue(
      apiError(400, 'VALIDATION_ERROR', 'Invalid request body.', [
        { path: 'quantity', message: 'Quantity cannot be less than the 30 units already produced.' },
      ]),
    );

    await wrapper.get('[data-testid="edit-order"]').trigger('click');
    await wrapper.get('form.order-form [name="quantity"]').setValue('40');
    await wrapper.get('form.order-form').trigger('submit');
    await flushPromises();

    expect(wrapper.find('form.order-form').exists()).toBe(true);
    expect(wrapper.text()).toContain('Quantity cannot be less than the 30 units already produced.');
  });

  it('closes the edit form and shows the order as it is now when it was completed elsewhere', async () => {
    await openPanel();
    vi.mocked(ordersApi.updateOrder).mockRejectedValue(
      apiError(409, 'ORDER_TERMINAL', 'Cannot modify order #7 while in terminal status "completed".'),
    );
    vi.mocked(ordersApi.getOrder).mockResolvedValue({
      ...ORDER,
      status: 'completed',
      completed_quantity: 120,
      remaining_quantity: 0,
      progress_percent: 100,
      completed_at: '2026-12-02T10:00:00.000Z',
    });

    await wrapper.get('[data-testid="edit-order"]').trigger('click');
    await wrapper.get('form.order-form [name="quantity"]').setValue('150');
    await wrapper.get('form.order-form').trigger('submit');
    await flushPromises();

    expect(wrapper.find('form.order-form').exists()).toBe(false);
    expect(wrapper.get('.detail-panel__note').text()).toBe('Completed orders can no longer be changed.');
    expect(wrapper.get('[data-testid="panel-status"]').text()).toBe(
      'Not saved. Completed orders can no longer be changed.',
    );
    expect(document.activeElement).toBe(wrapper.get('[data-testid="close-panel"]').element);
  });

  it('says the order is gone when it was deleted while being edited', async () => {
    await openPanel();
    const gone = apiError(404, 'NOT_FOUND', 'Production order #7 was not found.');
    vi.mocked(ordersApi.updateOrder).mockRejectedValue(gone);
    vi.mocked(ordersApi.getOrder).mockRejectedValue(gone);

    await wrapper.get('[data-testid="edit-order"]').trigger('click');
    await wrapper.get('form.order-form [name="quantity"]').setValue('150');
    await wrapper.get('form.order-form').trigger('submit');
    await flushPromises();

    expect(wrapper.find('form.order-form').exists()).toBe(false);
    expect(wrapper.get('[role="alert"]').text()).toContain('This order no longer exists. It may have been deleted.');
    expect(document.activeElement).toBe(wrapper.get('[data-testid="close-panel"]').element);
  });

  it('leaves the edit form without saving on Cancel', async () => {
    await openPanel();

    await wrapper.get('[data-testid="edit-order"]').trigger('click');
    await wrapper.get('form.order-form [name="quantity"]').setValue('150');
    await wrapper.findAll('form.order-form button').find((button) => button.text() === 'Cancel').trigger('click');

    expect(wrapper.find('form.order-form').exists()).toBe(false);
    expect(ordersApi.updateOrder).not.toHaveBeenCalled();
  });

  it('explains an order that could not be loaded', async () => {
    vi.mocked(ordersApi.getOrder).mockRejectedValue(apiError(404, 'NOT_FOUND', 'Production order #7 was not found.'));
    detail = useOrderDetailStore();
    const opening = detail.open(7);
    wrapper = mount(OrderDetailPanel, { attachTo: document.body });
    await opening;
    await flushPromises();

    expect(wrapper.get('[role="alert"]').text()).toContain('This order no longer exists. It may have been deleted.');
  });

  it('closes from its Close button and from Escape', async () => {
    await openPanel();

    await wrapper.get('[data-testid="close-panel"]').trigger('click');
    expect(detail.isOpen).toBe(false);

    wrapper.unmount();
    await openPanel();
    await wrapper.get('dialog').trigger('cancel');
    expect(detail.isOpen).toBe(false);
  });

  it('closes only the edit form on Escape while editing, like its Cancel button', async () => {
    await openPanel();
    await wrapper.get('[data-testid="edit-order"]').trigger('click');

    await wrapper.get('dialog').trigger('cancel');
    await flushPromises();

    expect(detail.isOpen).toBe(true);
    expect(wrapper.find('form.order-form').exists()).toBe(false);
    expect(document.activeElement).toBe(wrapper.get('[data-testid="edit-order"]').element);

    await wrapper.get('dialog').trigger('cancel');
    expect(detail.isOpen).toBe(false);
  });
});
