import { describe, expect, it } from 'vitest';
import {
  addDaysUtcIso,
  buildOrderPayload,
  isPastDueDate,
  isValidIsoDate,
  mapServerErrorToFields,
  validateOrderForm,
} from '../src/utils/orderForm.js';

const NOW = new Date('2026-12-02T10:00:00.000Z');

function validForm(overrides = {}) {
  return {
    order_number: '',
    product_name: 'Gear Hub',
    sku: 'SKU-GEAR',
    quantity: 10,
    workstation: 'Assembly Bay 1',
    priority_tier: 'normal',
    due_date: '2026-12-10',
    notes: '',
    ...overrides,
  };
}

describe('validateOrderForm', () => {
  it('returns no errors for a valid form', () => {
    expect(validateOrderForm(validForm())).toEqual({});
  });

  it.each([
    ['product_name', '', 'Product name is required.'],
    ['product_name', '  ', 'Product name is required.'],
    ['product_name', 'X', 'Product name must be at least 2 characters.'],
    ['product_name', 'x'.repeat(121), 'Product name must be at most 120 characters.'],
    ['sku', 'S', 'SKU must be at least 2 characters.'],
    ['sku', 'S'.repeat(41), 'SKU must be at most 40 characters.'],
    ['workstation', 'A', 'Workstation must be at least 2 characters.'],
    ['workstation', 'A'.repeat(81), 'Workstation must be at most 80 characters.'],
    ['quantity', '', 'Quantity is required.'],
    ['quantity', 1.5, 'Quantity must be a whole number.'],
    ['quantity', 0, 'Quantity must be at least 1.'],
    ['quantity', 1_000_001, 'Quantity cannot exceed 1,000,000.'],
    ['order_number', 'PO', 'Use 3-32 letters, digits, or hyphens, starting with a letter or digit.'],
    ['order_number', '-PO-1', 'Use 3-32 letters, digits, or hyphens, starting with a letter or digit.'],
    ['order_number', 'PO_1', 'Use 3-32 letters, digits, or hyphens, starting with a letter or digit.'],
    ['priority_tier', 'extreme', 'Choose a priority tier.'],
    ['due_date', '', 'Due date is required.'],
    ['due_date', '2026-02-30', 'Enter a valid date.'],
    ['notes', 'n'.repeat(501), 'Notes must be at most 500 characters.'],
  ])('flags %s = %j', (field, value, message) => {
    expect(validateOrderForm(validForm({ [field]: value }))).toEqual({ [field]: message });
  });

  it('accepts boundary values the server accepts', () => {
    expect(
      validateOrderForm(
        validForm({
          product_name: 'x'.repeat(120),
          sku: 'S'.repeat(40),
          quantity: 1_000_000,
          order_number: 'po-2026-1',
          notes: 'n'.repeat(500),
        }),
      ),
    ).toEqual({});
  });

  it('accepts a form with only the brief\x27s required fields: product, quantity, and due date', () => {
    expect(validateOrderForm(validForm({ sku: '', workstation: '  ' }))).toEqual({});
  });

  it('allows due dates in the past', () => {
    expect(validateOrderForm(validForm({ due_date: '2020-01-01' }))).toEqual({});
  });

  it('reports every invalid field at once', () => {
    const errors = validateOrderForm(validForm({ product_name: '', sku: 'S', quantity: '' }));
    expect(Object.keys(errors)).toEqual(['product_name', 'sku', 'quantity']);
  });
});

describe('buildOrderPayload', () => {
  it('trims text, uppercases codes, and omits a blank order number', () => {
    expect(
      buildOrderPayload(validForm({ product_name: '  Gear Hub ', sku: ' sku-9 ', notes: ' rush ' })),
    ).toEqual({
      product_name: 'Gear Hub',
      sku: 'SKU-9',
      quantity: 10,
      workstation: 'Assembly Bay 1',
      priority_tier: 'normal',
      due_date: '2026-12-10',
      notes: 'rush',
    });
  });

  it('sends blank optional fields as empty text', () => {
    const payload = buildOrderPayload(validForm({ sku: ' ', workstation: '' }));

    expect(payload.sku).toBe('');
    expect(payload.workstation).toBe('');
  });

  it('includes an uppercased order number when one is entered', () => {
    expect(buildOrderPayload(validForm({ order_number: ' po-x-100 ' })).order_number).toBe('PO-X-100');
  });
});

describe('dates', () => {
  it('validates real calendar dates only', () => {
    expect(isValidIsoDate('2026-12-31')).toBe(true);
    expect(isValidIsoDate('2026-02-29')).toBe(false);
    expect(isValidIsoDate('2028-02-29')).toBe(true);
    expect(isValidIsoDate('12/31/2026')).toBe(false);
    expect(isValidIsoDate(undefined)).toBe(false);
  });

  it('adds days on the UTC calendar', () => {
    expect(addDaysUtcIso(0, NOW)).toBe('2026-12-02');
    expect(addDaysUtcIso(30, NOW)).toBe('2027-01-01');
  });

  it('detects due dates before today', () => {
    expect(isPastDueDate('2026-12-01', NOW)).toBe(true);
    expect(isPastDueDate('2026-12-02', NOW)).toBe(false);
    expect(isPastDueDate('not-a-date', NOW)).toBe(false);
  });
});

describe('mapServerErrorToFields', () => {
  it('returns nothing for no error', () => {
    expect(mapServerErrorToFields(null)).toEqual({ fieldErrors: {}, formError: null });
  });

  it('maps validation details onto form fields, keeping the first message per field', () => {
    const result = mapServerErrorToFields({
      code: 'VALIDATION_ERROR',
      message: 'SKU must be at most 40 characters.',
      details: [
        { path: 'sku', message: 'SKU must be at most 40 characters.' },
        { path: 'sku', message: 'A later SKU message.' },
        { path: 'quantity', message: 'Quantity must be at least 1.' },
      ],
    });

    expect(result).toEqual({
      fieldErrors: {
        sku: 'SKU must be at most 40 characters.',
        quantity: 'Quantity must be at least 1.',
      },
      formError: null,
    });
  });

  it('shows details that do not belong to a field as a form-level message', () => {
    const result = mapServerErrorToFields({
      code: 'VALIDATION_ERROR',
      message: 'Field "status" is not allowed.',
      details: [{ path: 'status', message: 'Field "status" is not allowed.' }],
    });

    expect(result).toEqual({ fieldErrors: {}, formError: 'Field "status" is not allowed.' });
  });

  it('puts a duplicate order number error on the order number field', () => {
    expect(
      mapServerErrorToFields({
        code: 'DUPLICATE_ORDER_NUMBER',
        message: 'Order number "PO-1" already exists.',
        details: { order_number: 'PO-1' },
      }),
    ).toEqual({ fieldErrors: { order_number: 'Order number "PO-1" already exists.' }, formError: null });
  });

  it('falls back to the error message for other failures', () => {
    expect(
      mapServerErrorToFields({ code: 'NETWORK_ERROR', message: 'Unable to reach the server.' }),
    ).toEqual({ fieldErrors: {}, formError: 'Unable to reach the server.' });
  });
});
