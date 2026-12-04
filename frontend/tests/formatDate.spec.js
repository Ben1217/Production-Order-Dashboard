import { describe, expect, it } from 'vitest';
import { formatDisplayDate, formatDueHint, formatTimeOfDay } from '../src/utils/formatDate.js';

describe('formatDisplayDate', () => {
  it('writes the day first and the month as a word', () => {
    expect(formatDisplayDate('2026-12-04')).toBe('4 Dec 2026');
    expect(formatDisplayDate('2027-01-31')).toBe('31 Jan 2027');
    expect(formatDisplayDate('2026-09-09')).toBe('9 Sep 2026');
  });

  it('leaves anything that is not a YYYY-MM-DD date unchanged', () => {
    expect(formatDisplayDate('not a date')).toBe('not a date');
    expect(formatDisplayDate('2026-13-01')).toBe('2026-13-01');
    expect(formatDisplayDate(undefined)).toBe('');
  });
});

describe('formatDueHint', () => {
  const openOrder = (daysUntilDue) => ({ status: 'pending', days_until_due: daysUntilDue });

  it('spells out how many days are left or overdue', () => {
    expect(formatDueHint(openOrder(-1))).toBe('1 day overdue');
    expect(formatDueHint(openOrder(-12))).toBe('12 days overdue');
    expect(formatDueHint(openOrder(0))).toBe('Due today');
    expect(formatDueHint(openOrder(1))).toBe('Due tomorrow');
    expect(formatDueHint(openOrder(2))).toBe('In 2 days');
    expect(formatDueHint(openOrder(30))).toBe('In 30 days');
  });

  it('says Closed for completed and cancelled orders, whatever their due date', () => {
    expect(formatDueHint({ status: 'completed', days_until_due: -5 })).toBe('Closed');
    expect(formatDueHint({ status: 'cancelled', days_until_due: 3 })).toBe('Closed');
  });

  it('still counts days for orders that are on hold or in progress', () => {
    expect(formatDueHint({ status: 'on_hold', days_until_due: -2 })).toBe('2 days overdue');
    expect(formatDueHint({ status: 'in_progress', days_until_due: 5 })).toBe('In 5 days');
  });
});

describe('formatTimeOfDay', () => {
  it('shows hours and minutes', () => {
    const text = formatTimeOfDay(new Date(2026, 11, 4, 9, 7));

    expect(text).toMatch(/9/);
    expect(text).toMatch(/07/);
  });
});
