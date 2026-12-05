import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import ProgressBar from '../src/components/ProgressBar.vue';

describe('ProgressBar.vue', () => {
  it('exposes the produced and planned units to assistive technology', () => {
    const wrapper = mount(ProgressBar, { props: { completed: 30, planned: 120 } });

    const bar = wrapper.get('[role="progressbar"]');
    expect(bar.attributes()).toMatchObject({
      'aria-label': 'Production progress',
      'aria-valuemin': '0',
      'aria-valuemax': '120',
      'aria-valuenow': '30',
      'aria-valuetext': '30 of 120 units (25%)',
    });
  });

  it('fills to the share produced and prints the percentage', () => {
    const wrapper = mount(ProgressBar, { props: { completed: 30, planned: 120 } });

    expect(wrapper.get('.progress__fill').attributes('style')).toContain('width: 25%');
    expect(wrapper.get('.progress__value').text()).toBe('25%');
  });

  it('rounds down, so only a finished order reads 100%', () => {
    const wrapper = mount(ProgressBar, { props: { completed: 199, planned: 200 } });

    expect(wrapper.get('.progress__value').text()).toBe('99%');
  });

  it('accepts its own label and can hide the printed percentage', () => {
    const wrapper = mount(ProgressBar, {
      props: { completed: 1, planned: 4, label: 'PO-7 progress', showValue: false },
    });

    expect(wrapper.get('[role="progressbar"]').attributes('aria-label')).toBe('PO-7 progress');
    expect(wrapper.find('.progress__value').exists()).toBe(false);
  });
});
