import { describe, expect, it } from 'vitest';
import { toCsv } from '../src/utils/csv.js';

const COLUMNS = [
  { header: 'Order', value: (row) => row.order },
  { header: 'Qty', value: (row) => row.qty },
  { header: 'Notes', value: (row) => row.notes },
];

describe('toCsv', () => {
  it('writes a header row and one CRLF-terminated line per row', () => {
    expect(toCsv([{ order: 'PO-1', qty: 5, notes: '' }], COLUMNS)).toBe('Order,Qty,Notes\r\nPO-1,5,\r\n');
  });

  it('quotes values containing commas, quotes or line breaks', () => {
    const csv = toCsv([{ order: 'PO-2', qty: 1, notes: 'cut, then "deburr"\nship' }], COLUMNS);

    expect(csv).toBe('Order,Qty,Notes\r\nPO-2,1,"cut, then ""deburr""\nship"\r\n');
  });

  it('stops text that a spreadsheet would run as a formula, but leaves numbers alone', () => {
    const csv = toCsv(
      [
        { order: '=HYPERLINK("http://x")', qty: -3, notes: '+1' },
        { order: '@SUM(A1)', qty: 0, notes: '-note' },
      ],
      COLUMNS,
    );

    expect(csv.split('\r\n').slice(1, 3)).toEqual([`"'=HYPERLINK(""http://x"")",-3,'+1`, `'@SUM(A1),0,'-note`]);
  });

  it('writes null and undefined as empty cells and booleans as words', () => {
    const columns = [{ header: 'A', value: () => null }, { header: 'B', value: () => undefined }, { header: 'C', value: () => true }];

    expect(toCsv([{}], columns)).toBe('A,B,C\r\n,,true\r\n');
  });
});
