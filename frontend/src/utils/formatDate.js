/** Short month names, fixed here so the output never depends on the browser's locale data. */
const MONTH_NAMES = Object.freeze([
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
]);

const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Completed and cancelled orders have no due-date pressure left. */
const CLOSED_STATUSES = Object.freeze(['completed', 'cancelled']);

const timeOfDayFormat = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });

/**
 * Formats a calendar date as "4 Dec 2026". The day comes first and the month is written
 * out, so the date cannot be misread the way 12/07/2026 can.
 *
 * @param {string} isoDate a date in YYYY-MM-DD form, as the API sends `due_date`
 * @returns {string} the readable date, or the input unchanged when it is not YYYY-MM-DD
 */
export function formatDisplayDate(isoDate) {
  const match = ISO_DATE_PATTERN.exec(isoDate ?? '');
  if (!match) return isoDate ?? '';
  const [, year, month, day] = match;
  const monthName = MONTH_NAMES[Number(month) - 1];
  if (!monthName) return isoDate;
  return `${Number(day)} ${monthName} ${year}`;
}

/** @returns {string} "1 day" or "N days" */
function formatDays(count) {
  return count === 1 ? '1 day' : `${count} days`;
}

/**
 * A plain-language hint about when an order is due, such as "In 9 days" or "1 day overdue".
 *
 * @param {{ status: string, days_until_due: number }} order fields from the API
 * @returns {string}
 */
export function formatDueHint(order) {
  if (CLOSED_STATUSES.includes(order.status)) return 'Closed';
  const days = order.days_until_due;
  if (days < 0) return `${formatDays(Math.abs(days))} overdue`;
  if (days === 0) return 'Due today';
  if (days === 1) return 'Due tomorrow';
  return `In ${formatDays(days)}`;
}

/**
 * Formats a moment as a time of day in the user's own clock style, such as "10:42 AM".
 *
 * @param {Date} date
 * @returns {string}
 */
export function formatTimeOfDay(date) {
  return timeOfDayFormat.format(date);
}
