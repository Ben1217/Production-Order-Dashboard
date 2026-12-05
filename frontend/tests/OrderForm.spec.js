import { afterEach, describe, expect, it } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import OrderForm from '../src/components/OrderForm.vue';

describe('OrderForm.vue', () => {
  let wrapper;

  function mountForm(props = {}, options = {}) {
    wrapper = mount(OrderForm, { props, ...options });
    return wrapper;
  }

  function field(name) {
    return wrapper.get(`[name="${name}"]`);
  }

  function errorFor(name) {
    const describedBy = field(name).attributes('aria-describedby') ?? '';
    const errorId = describedBy.split(' ').find((id) => id.endsWith('-error'));
    return errorId ? wrapper.find(`[id="${errorId}"]`) : null;
  }

  async function fillValidForm() {
    await field('product_name').setValue('  Gear Hub ');
    await field('sku').setValue('sku-gear');
    await field('quantity').setValue('120');
    await field('workstation').setValue('Assembly Bay 1');
    await field('priority_tier').setValue('high');
    await field('due_date').setValue('2099-01-15');
  }

  async function submit() {
    await wrapper.get('form').trigger('submit');
    await flushPromises();
  }

  afterEach(() => {
    wrapper?.unmount();
    wrapper = undefined;
  });

  it('gives every field a programmatically associated label', () => {
    mountForm();

    for (const control of wrapper.findAll('input, select, textarea')) {
      const id = control.attributes('id');
      expect(id).toBeTruthy();
      expect(wrapper.find(`label[for="${id}"]`).exists()).toBe(true);
    }
  });

  it('emits a trimmed, normalised payload and omits a blank order number', async () => {
    mountForm();
    await fillValidForm();

    await submit();

    expect(wrapper.emitted('create')).toEqual([
      [
        {
          product_name: 'Gear Hub',
          sku: 'SKU-GEAR',
          quantity: 120,
          workstation: 'Assembly Bay 1',
          priority_tier: 'high',
          due_date: '2099-01-15',
          notes: '',
        },
      ],
    ]);
  });

  it('shows each problem beside its field and does not submit', async () => {
    mountForm();
    await field('product_name').setValue('');
    await field('sku').setValue('S');
    await field('quantity').setValue('');

    await submit();

    expect(wrapper.emitted('create')).toBeUndefined();
    expect(field('product_name').attributes('aria-invalid')).toBe('true');
    expect(errorFor('product_name').text()).toBe('Product name is required.');
    expect(errorFor('sku').text()).toBe('SKU must be at least 2 characters.');
    expect(errorFor('quantity').text()).toBe('Quantity is required.');
    expect(field('workstation').attributes('aria-invalid')).toBeUndefined();
  });

  it('creates an order from product name, quantity, and due date alone', async () => {
    mountForm();
    await field('product_name').setValue('Gear Hub');
    await field('quantity').setValue('12');
    await field('due_date').setValue('2099-01-15');

    await submit();

    const [[payload]] = wrapper.emitted('create');
    expect(payload).toMatchObject({ product_name: 'Gear Hub', quantity: 12, due_date: '2099-01-15' });
    expect(payload.sku).toBe('');
    expect(payload.workstation).toBe('');
  });

  it('calls the tier "Planner priority" and explains it beside the field', () => {
    mountForm();
    const select = field('priority_tier');

    expect(wrapper.get(`label[for="${select.attributes('id')}"]`).text()).toContain('Planner priority');
    expect(wrapper.get(`[id="${select.attributes('aria-describedby')}"]`).text()).toContain(
      'How urgent this order is.',
    );
  });

  it('marks SKU and workstation as optional', () => {
    mountForm();

    for (const name of ['product_name', 'quantity', 'priority_tier', 'due_date']) {
      expect(field(name).attributes('required'), name).toBeDefined();
    }
    for (const name of ['sku', 'workstation', 'order_number', 'notes']) {
      expect(field(name).attributes('required'), name).toBeUndefined();
    }
  });

  it('moves keyboard focus to the first invalid field', async () => {
    mountForm({}, { attachTo: document.body });
    await field('product_name').setValue('Gear Hub');
    await field('sku').setValue('S');

    await submit();

    expect(document.activeElement).toBe(field('sku').element);
  });

  it('clears a field error as soon as the user edits that field', async () => {
    mountForm();
    await field('product_name').setValue('');
    await submit();
    expect(errorFor('product_name')).not.toBeNull();

    await field('product_name').setValue('Gear Hub');

    expect(field('product_name').attributes('aria-invalid')).toBeUndefined();
    expect(errorFor('product_name')).toBeNull();
  });

  it('warns about a past due date but still allows the order', async () => {
    mountForm();
    await fillValidForm();
    await field('due_date').setValue('2020-01-01');

    expect(wrapper.get('[data-testid="past-due-hint"]').text()).toContain('overdue');
    expect(field('due_date').attributes('aria-describedby')).toContain(
      wrapper.get('[data-testid="past-due-hint"]').attributes('id'),
    );

    await submit();
    expect(wrapper.emitted('create')[0][0].due_date).toBe('2020-01-01');
  });

  it('shows server validation messages beside the matching fields', async () => {
    mountForm({}, { attachTo: document.body });

    await wrapper.setProps({
      serverError: {
        code: 'VALIDATION_ERROR',
        message: 'SKU must be at most 40 characters.',
        details: [{ path: 'sku', message: 'SKU must be at most 40 characters.' }],
      },
    });
    await flushPromises();

    expect(errorFor('sku').text()).toBe('SKU must be at most 40 characters.');
    expect(document.activeElement).toBe(field('sku').element);
  });

  it('puts a duplicate order number error on the order number field', async () => {
    mountForm();

    await wrapper.setProps({
      serverError: { code: 'DUPLICATE_ORDER_NUMBER', message: 'Order number "PO-1" already exists.' },
    });

    expect(errorFor('order_number').text()).toBe('Order number "PO-1" already exists.');
    expect(wrapper.find('[data-testid="form-error"]').exists()).toBe(false);
  });

  it('shows other server failures as a form-level alert', async () => {
    mountForm();

    await wrapper.setProps({
      serverError: { code: 'NETWORK_ERROR', message: 'Unable to reach the server.' },
    });

    const alert = wrapper.get('[data-testid="form-error"]');
    expect(alert.attributes('role')).toBe('alert');
    expect(alert.text()).toBe('Unable to reach the server.');
  });

  it('resets values and errors through its exposed reset()', async () => {
    mountForm();
    await field('product_name').setValue('Gear Hub');
    await field('sku').setValue('S');
    await submit();

    wrapper.vm.reset();
    await flushPromises();

    expect(field('product_name').element.value).toBe('');
    expect(field('quantity').element.value).toBe('50');
    expect(field('priority_tier').element.value).toBe('normal');
    expect(errorFor('sku')).toBeNull();
  });

  it('disables its buttons and shows progress while submitting', () => {
    mountForm({ submitting: true });

    const submitButton = wrapper.get('button[type="submit"]');
    expect(submitButton.text()).toBe('Creating...');
    expect(submitButton.attributes('disabled')).toBeDefined();
    expect(wrapper.get('button[type="button"]').attributes('disabled')).toBeDefined();
  });

  describe('editing an existing order', () => {
    const ORDER = Object.freeze({
      id: 7,
      order_number: 'PO-2026-1007',
      product_name: 'Gear Hub',
      sku: 'SKU-GEAR',
      quantity: 120,
      completed_quantity: 30,
      workstation: 'Assembly Bay 1',
      priority_tier: 'high',
      due_date: '2026-12-10',
      notes: 'Use jig B',
      status: 'in_progress',
    });

    it('takes the heading level of the section it is placed in', () => {
      mountForm({ order: ORDER, headingLevel: 4 });

      expect(wrapper.find('h2').exists()).toBe(false);
      const heading = wrapper.get('h4');
      expect(heading.text()).toBe('Edit order PO-2026-1007');
      expect(wrapper.get('section').attributes('aria-labelledby')).toBe(heading.attributes('id'));
    });

    it('starts from the saved order, which it names, and does not offer to change its number', () => {
      mountForm({ order: ORDER });

      expect(wrapper.get('h2').text()).toBe('Edit order PO-2026-1007');
      expect(field('product_name').element.value).toBe('Gear Hub');
      expect(field('quantity').element.value).toBe('120');
      expect(field('priority_tier').element.value).toBe('high');
      expect(field('due_date').element.value).toBe('2026-12-10');
      expect(field('notes').element.value).toBe('Use jig B');
      expect(wrapper.find('[name="order_number"]').exists()).toBe(false);
      expect(wrapper.get('button[type="submit"]').text()).toBe('Save changes');
    });

    it('emits only the fields that changed', async () => {
      mountForm({ order: ORDER });
      await field('quantity').setValue('150');
      await field('notes').setValue('  Use jig C ');

      await submit();

      expect(wrapper.emitted('save')).toEqual([[{ quantity: 150, notes: 'Use jig C' }]]);
      expect(wrapper.emitted('create')).toBeUndefined();
    });

    it('says so instead of saving when nothing changed', async () => {
      mountForm({ order: ORDER });

      await submit();

      expect(wrapper.emitted('save')).toBeUndefined();
      expect(wrapper.get('[data-testid="form-error"]').text()).toBe('Nothing has changed yet.');
    });

    it('will not lower the quantity below the units already produced', async () => {
      mountForm({ order: ORDER });
      await field('quantity').setValue('20');

      await submit();

      expect(wrapper.emitted('save')).toBeUndefined();
      expect(errorFor('quantity').text()).toBe('Quantity cannot be less than the 30 units already produced.');
    });

    it('offers Cancel instead of Clear', async () => {
      mountForm({ order: ORDER });

      const cancel = wrapper.get('button[type="button"]');
      expect(cancel.text()).toBe('Cancel');
      await cancel.trigger('click');

      expect(wrapper.emitted('cancel')).toHaveLength(1);
    });

    it('shows a rejected save beside the field, or as a form message', async () => {
      mountForm({ order: ORDER });

      await wrapper.setProps({
        serverError: { code: 'ORDER_TERMINAL', message: 'Cannot modify order #7 while in terminal status "completed".' },
      });
      await flushPromises();

      expect(wrapper.get('[data-testid="form-error"]').text()).toBe(
        'Cannot modify order #7 while in terminal status "completed".',
      );
    });

    it('shows progress while saving', () => {
      mountForm({ order: ORDER, submitting: true });

      expect(wrapper.get('button[type="submit"]').text()).toBe('Saving...');
    });
  });
});
