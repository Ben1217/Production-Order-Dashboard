import { describe, expect, it } from 'vitest';
import { describeActivity, formatActivityTime } from '../src/utils/activity.js';

function entry(event_type, details, actor = 'planner') {
  return { id: 1, order_id: 3, event_type, actor, details, created_at: '2026-12-02T10:00:00.000Z' };
}

describe('describeActivity', () => {
  it('describes a new order', () => {
    expect(
      describeActivity(entry('created', { order_number: 'PO-1', quantity: 1200, priority_tier: 'high', due_date: '2026-12-10' })),
    ).toEqual({
      title: 'Order created',
      lines: ['1,200 units, High priority, due 10 Dec 2026'],
      actor: 'planner',
    });
  });

  it('says where an order with no recorded creation came from', () => {
    expect(describeActivity(entry('created', { source: 'sample data' }, 'system')).lines).toEqual([
      'Added with the sample data',
    ]);
    expect(describeActivity(entry('created', { source: 'existing' }, 'system')).lines).toEqual([
      'Created before history was recorded',
    ]);
  });

  it('lists each edited field with its old and new value, in words', () => {
    const described = describeActivity(
      entry('updated', {
        changes: {
          quantity: { from: 100, to: 1200 },
          priority_tier: { from: 'normal', to: 'urgent' },
          due_date: { from: '2026-12-10', to: '2026-12-12' },
          workstation: { from: '', to: 'Line A' },
          notes: { from: '', to: 'Use the new fixture' },
        },
      }),
    );

    // Listed in the order the edit form shows the fields.
    expect(described.title).toBe('Details edited');
    expect(described.lines).toEqual([
      'Quantity: 100 → 1,200',
      'Workstation: (none) → Line A',
      'Planner priority: Normal → Urgent',
      'Due date: 10 Dec 2026 → 12 Dec 2026',
      'Notes updated',
    ]);
  });

  it('describes status changes and recorded production', () => {
    expect(describeActivity(entry('status_changed', { from: 'pending', to: 'in_progress' }))).toMatchObject({
      title: 'Status changed',
      lines: ['Pending → In Progress'],
    });
    expect(describeActivity(entry('production_recorded', { from: 0, to: 30, quantity: 120 }))).toMatchObject({
      title: 'Production recorded',
      lines: ['Produced 0 → 30 of 120 units (25%)'],
    });
  });

  it('names the system for changes no person made', () => {
    expect(describeActivity(entry('created', { source: 'sample data' }, 'system')).actor).toBe('System');
  });

  it('still shows an event type it does not know', () => {
    expect(describeActivity(entry('archived', {}))).toEqual({ title: 'archived', lines: [], actor: 'planner' });
  });
});

describe('formatActivityTime', () => {
  it('writes the date with the month in words and the local time', () => {
    expect(formatActivityTime('2026-12-02T10:00:00.000Z')).toMatch(/^\d{1,2} Dec 2026, /);
  });
});
