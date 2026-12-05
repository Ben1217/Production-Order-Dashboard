import { afterEach, describe, expect, it } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import RecordProductionForm from '../src/components/RecordProductionForm.vue';

const ORDER = Object.freeze({ id: 7, order_number: 'PO-7', quantity: 80, completed_quantity: 20 });

describe('RecordProductionForm.vue', () => {
  let wrapper;

  function mountForm(props = {}) {
    wrapper = mount(RecordProductionForm, { props: { order: ORDER, ...props } });
    return wrapper;
  }

  function input() {
    return wrapper.get('input[name="completed_quantity"]');
  }

  function fieldError() {
    const describedBy = input().attributes('aria-describedby') ?? '';
    const errorId = describedBy.split(' ').find((id) => id.endsWith('-error'));
    return errorId ? wrapper.find(`[id="${errorId}"]`).text() : null;
  }

  async function submit() {
    await wrapper.get('form').trigger('submit');
    await flushPromises();
  }

  afterEach(() => {
    wrapper?.unmount();
  });

  it('starts from the recorded count and names the planned quantity', () => {
    mountForm();

    expect(input().element.value).toBe('20');
    expect(wrapper.get(`label[for="${input().attributes('id')}"]`).text()).toBe('Units produced so far');
    expect(wrapper.text()).toContain('of 80 planned');
  });

  it('emits the new count', async () => {
    mountForm();
    await input().setValue('45');

    await submit();

    expect(wrapper.emitted('record')).toEqual([[45]]);
  });

  it.each([
    ['81', 'Produced quantity cannot exceed the planned quantity of 80.'],
    ['-1', 'Produced quantity cannot be negative.'],
    ['', 'Enter the number of units produced so far.'],
  ])('rejects %j beside the field without emitting', async (value, message) => {
    mountForm();
    await input().setValue(value);

    await submit();

    expect(wrapper.emitted('record')).toBeUndefined();
    expect(fieldError()).toBe(message);
    expect(input().attributes('aria-invalid')).toBe('true');
  });

  it('asks for a different count when it has not changed', async () => {
    mountForm();

    await submit();

    expect(wrapper.emitted('record')).toBeUndefined();
    expect(wrapper.get('[role="alert"]').text()).toBe('That is already the recorded count. Enter the new total.');
  });

  it('shows a rejected save from the server', async () => {
    mountForm();

    await wrapper.setProps({
      serverError: {
        code: 'ORDER_NOT_STARTED',
        message: 'Order #7 has not been started; start it before recording produced units.',
      },
    });
    await flushPromises();

    expect(wrapper.get('[role="alert"]').text()).toBe(
      'Order #7 has not been started; start it before recording produced units.',
    );
  });

  it('shows a server message about the count beside the field', async () => {
    mountForm();

    await wrapper.setProps({
      serverError: {
        code: 'VALIDATION_ERROR',
        message: 'x',
        details: [{ path: 'completed_quantity', message: 'Produced quantity cannot exceed the planned quantity of 80.' }],
      },
    });
    await flushPromises();

    expect(fieldError()).toBe('Produced quantity cannot exceed the planned quantity of 80.');
  });

  it('follows the order when its recorded count changes', async () => {
    mountForm();

    await wrapper.setProps({ order: { ...ORDER, completed_quantity: 45 } });

    expect(input().element.value).toBe('45');
  });

  it('shows progress while saving', () => {
    mountForm({ submitting: true });

    const button = wrapper.get('button[type="submit"]');
    expect(button.text()).toBe('Saving...');
    expect(button.attributes('disabled')).toBeDefined();
  });
});
