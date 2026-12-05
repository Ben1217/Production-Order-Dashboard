import { findStatusOption } from '../constants/orderStatuses.js';
import { PRIORITY_TIER_OPTIONS } from '../constants/priorityTiers.js';
import { formatDisplayDate, formatTimeOfDay } from './formatDate.js';

const numberFormat = new Intl.NumberFormat('en-US');

/** Edited fields in the order the order form shows them, with their labels. */
const FIELD_LABELS = Object.freeze({
  product_name: 'Product',
  sku: 'SKU',
  quantity: 'Quantity',
  workstation: 'Workstation',
  priority_tier: 'Planner priority',
  due_date: 'Due date',
  notes: 'Notes',
});

/** Where a "created" entry came from when it was not recorded as the order was made. */
const CREATED_SOURCES = Object.freeze({
  'sample data': 'Added with the sample data',
  existing: 'Created before history was recorded',
});

const SYSTEM_ACTOR = 'system';

function tierLabel(tier) {
  return PRIORITY_TIER_OPTIONS.find((option) => option.value === tier)?.label ?? tier;
}

function statusLabel(status) {
  return findStatusOption(status)?.label ?? status;
}

function formatFieldValue(field, value) {
  if (value === '' || value === null || value === undefined) return '(none)';
  if (field === 'quantity') return numberFormat.format(value);
  if (field === 'priority_tier') return tierLabel(value);
  if (field === 'due_date') return formatDisplayDate(value);
  return String(value);
}

function describeCreated(details) {
  const source = CREATED_SOURCES[details.source];
  if (source) return [source];
  return [
    `${numberFormat.format(details.quantity)} units, ${tierLabel(details.priority_tier)} priority, ` +
      `due ${formatDisplayDate(details.due_date)}`,
  ];
}

function describeEdits(details) {
  const changes = details.changes ?? {};
  return Object.keys(FIELD_LABELS)
    .filter((field) => field in changes)
    .map((field) => {
      // Notes can be long, so the entry only says they changed.
      if (field === 'notes') return 'Notes updated';
      const { from, to } = changes[field];
      return `${FIELD_LABELS[field]}: ${formatFieldValue(field, from)} → ${formatFieldValue(field, to)}`;
    });
}

function describeProduction({ from, to, quantity }) {
  const percent = quantity > 0 ? Math.floor((to * 100) / quantity) : 0;
  return [
    `Produced ${numberFormat.format(from)} → ${numberFormat.format(to)} of ${numberFormat.format(quantity)} units (${percent}%)`,
  ];
}

const DESCRIBERS = Object.freeze({
  created: { title: 'Order created', lines: describeCreated },
  updated: { title: 'Details edited', lines: describeEdits },
  status_changed: {
    title: 'Status changed',
    lines: ({ from, to }) => [`${statusLabel(from)} → ${statusLabel(to)}`],
  },
  production_recorded: { title: 'Production recorded', lines: describeProduction },
});

/**
 * A history entry in words: a title, one line per detail, and who made the change.
 *
 * @param {{ event_type: string, actor: string, details: object }} entry from GET /api/orders/:id/activity
 * @returns {{ title: string, lines: string[], actor: string }}
 */
export function describeActivity(entry) {
  const actor = entry.actor === SYSTEM_ACTOR ? 'System' : entry.actor || 'Unknown user';
  const describer = DESCRIBERS[entry.event_type];
  if (!describer) {
    return { title: entry.event_type, lines: [], actor };
  }
  return { title: describer.title, lines: describer.lines(entry.details ?? {}), actor };
}

function pad(value) {
  return String(value).padStart(2, '0');
}

/**
 * When a history entry happened, in the user's time zone: "2 Dec 2026, 10:00 AM".
 *
 * @param {string} isoTimestamp
 */
export function formatActivityTime(isoTimestamp) {
  const date = new Date(isoTimestamp);
  const localDate = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  return `${formatDisplayDate(localDate)}, ${formatTimeOfDay(date)}`;
}
