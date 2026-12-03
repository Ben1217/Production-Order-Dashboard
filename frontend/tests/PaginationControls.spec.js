import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import PaginationControls from '../src/components/PaginationControls.vue';

function mountPagination(props = {}) {
  return mount(PaginationControls, {
    props: { page: 2, pageSize: 25, totalItems: 1234, totalPages: 50, ...props },
  });
}

describe('PaginationControls.vue', () => {
  it('describes the visible range of orders', () => {
    const wrapper = mountPagination();

    expect(wrapper.get('[data-testid="pagination-range"]').text()).toBe('Showing 26–50 of 1,234 orders');
    expect(wrapper.text()).toContain('Page 2 of 50');
    expect(wrapper.get('nav').attributes('aria-label')).toBe('Order list pages');
  });

  it('caps the range at the total on the last page', () => {
    const wrapper = mountPagination({ page: 50 });

    expect(wrapper.get('[data-testid="pagination-range"]').text()).toBe('Showing 1,226–1,234 of 1,234 orders');
  });

  it('uses the singular "order" when exactly one order matches', () => {
    const wrapper = mountPagination({ page: 1, totalItems: 1, totalPages: 1 });

    expect(wrapper.get('[data-testid="pagination-range"]').text()).toBe('Showing 1–1 of 1 order');
  });

  it('disables first/previous on the first page and next/last on the last page', () => {
    const first = mountPagination({ page: 1 });
    expect(first.get('[data-testid="pagination-first"]').attributes('disabled')).toBeDefined();
    expect(first.get('[data-testid="pagination-prev"]').attributes('disabled')).toBeDefined();
    expect(first.get('[data-testid="pagination-next"]').attributes('disabled')).toBeUndefined();

    const last = mountPagination({ page: 50 });
    expect(last.get('[data-testid="pagination-next"]').attributes('disabled')).toBeDefined();
    expect(last.get('[data-testid="pagination-last"]').attributes('disabled')).toBeDefined();
    expect(last.get('[data-testid="pagination-prev"]').attributes('disabled')).toBeUndefined();
  });

  it('emits the target page for each navigation button', async () => {
    const wrapper = mountPagination({ page: 5 });

    await wrapper.get('[data-testid="pagination-first"]').trigger('click');
    await wrapper.get('[data-testid="pagination-prev"]').trigger('click');
    await wrapper.get('[data-testid="pagination-next"]').trigger('click');
    await wrapper.get('[data-testid="pagination-last"]').trigger('click');

    expect(wrapper.emitted('page-change')).toEqual([[1], [4], [6], [50]]);
  });

  it('emits the new page size as a number', async () => {
    const wrapper = mountPagination();

    await wrapper.get('select').setValue('50');

    expect(wrapper.emitted('page-size-change')).toEqual([[50]]);
  });

  it('disables every control while a page is loading', () => {
    const wrapper = mountPagination({ disabled: true });

    for (const control of wrapper.findAll('button, select')) {
      expect(control.attributes('disabled')).toBeDefined();
    }
  });
});
