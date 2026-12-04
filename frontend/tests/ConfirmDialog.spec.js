import { afterEach, describe, expect, it, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import ConfirmDialog from '../src/components/ConfirmDialog.vue';

const PROPS = {
  title: 'Delete order PO-2026-1002?',
  message: 'This cannot be undone.',
  confirmLabel: 'Delete order',
  cancelLabel: 'Keep order',
};

describe('ConfirmDialog.vue', () => {
  let wrapper;
  let opener;

  function mountDialog() {
    wrapper = mount(ConfirmDialog, { props: PROPS, attachTo: document.body });
    return wrapper;
  }

  afterEach(() => {
    wrapper?.unmount();
    wrapper = undefined;
    opener?.remove();
    opener = undefined;
    vi.restoreAllMocks();
  });

  it('asks the question with named buttons and starts on the safe choice', () => {
    mountDialog();

    const dialog = wrapper.get('[data-testid="confirm-dialog"]');
    expect(dialog.attributes('role')).toBe('alertdialog');
    expect(dialog.attributes('open')).toBeDefined();
    expect(wrapper.get(`#${dialog.attributes('aria-labelledby')}`).text()).toBe(PROPS.title);
    expect(wrapper.get(`#${dialog.attributes('aria-describedby')}`).text()).toBe(PROPS.message);
    expect(wrapper.get('[data-testid="confirm-dialog-confirm"]').text()).toBe('Delete order');
    expect(document.activeElement).toBe(wrapper.get('[data-testid="confirm-dialog-cancel"]').element);
  });

  it('opens as a modal where the browser supports it', () => {
    const showModal = vi.fn();
    HTMLDialogElement.prototype.showModal = showModal;
    try {
      mountDialog();

      expect(showModal).toHaveBeenCalledTimes(1);
    } finally {
      delete HTMLDialogElement.prototype.showModal;
    }
  });

  it('answers confirm only once, however often the button is pressed', async () => {
    mountDialog();
    const confirmButton = wrapper.get('[data-testid="confirm-dialog-confirm"]');

    await confirmButton.trigger('click');
    await confirmButton.trigger('click');
    await wrapper.get('[data-testid="confirm-dialog-cancel"]').trigger('click');

    expect(wrapper.emitted('confirm')).toHaveLength(1);
    expect(wrapper.emitted('cancel')).toBeUndefined();
  });

  it('answers cancel from the safe button', async () => {
    mountDialog();

    await wrapper.get('[data-testid="confirm-dialog-cancel"]').trigger('click');

    expect(wrapper.emitted('cancel')).toHaveLength(1);
    expect(wrapper.emitted('confirm')).toBeUndefined();
  });

  it('treats Esc as cancel and keeps the dialog open for the parent to close', async () => {
    mountDialog();
    const dialog = wrapper.get('[data-testid="confirm-dialog"]');
    const escape = new Event('cancel', { cancelable: true });

    dialog.element.dispatchEvent(escape);

    expect(escape.defaultPrevented).toBe(true);
    expect(wrapper.emitted('cancel')).toHaveLength(1);
  });

  it('treats the browser closing the dialog as cancel', async () => {
    mountDialog();

    await wrapper.get('[data-testid="confirm-dialog"]').trigger('close');

    expect(wrapper.emitted('cancel')).toHaveLength(1);
  });

  it('returns focus to the control that opened it when it goes away', () => {
    opener = document.createElement('button');
    document.body.appendChild(opener);
    opener.focus();
    mountDialog();
    expect(document.activeElement).not.toBe(opener);

    wrapper.unmount();
    wrapper = undefined;

    expect(document.activeElement).toBe(opener);
  });
});
