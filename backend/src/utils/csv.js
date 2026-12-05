/**
 * CSV writing (RFC 4180: comma-separated, CRLF line ends, double quotes doubled).
 */

/** Text starting with one of these runs as a formula in Excel or Sheets (CSV injection). */
const FORMULA_TRIGGERS = /^[=+\-@\t\r]/;

function formatCell(value) {
  if (value === null || value === undefined) return '';
  if (typeof value !== 'string') return String(value);

  // A leading apostrophe makes a spreadsheet show the text instead of evaluating it.
  const safe = FORMULA_TRIGGERS.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

/**
 * @template T
 * @param {T[]} rows
 * @param {{ header: string, value: (row: T) => unknown }[]} columns
 * @returns {string} a header line, then one line per row, each ending in CRLF
 */
export function toCsv(rows, columns) {
  const lines = [
    columns.map(({ header }) => formatCell(header)).join(','),
    ...rows.map((row) => columns.map(({ value }) => formatCell(value(row))).join(',')),
  ];
  return lines.map((line) => `${line}\r\n`).join('');
}
