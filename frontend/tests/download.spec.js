import { afterEach, describe, expect, it, vi } from 'vitest';
import { downloadFile } from '../src/utils/download.js';

describe('downloadFile', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('saves the file under its name through a temporary link, then releases it', () => {
    vi.useFakeTimers();
    const createObjectURL = vi.fn(() => 'blob:orders');
    const revokeObjectURL = vi.fn();
    vi.stubGlobal('URL', { ...URL, createObjectURL, revokeObjectURL });
    const clicked = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function recordClick() {
      clicked.push({ href: this.getAttribute('href'), download: this.download, attached: this.isConnected });
    });
    const blob = new Blob(['a,b']);

    downloadFile(blob, 'orders.csv');

    expect(createObjectURL).toHaveBeenCalledWith(blob);
    expect(clicked).toEqual([{ href: 'blob:orders', download: 'orders.csv', attached: true }]);
    expect(document.querySelector('a[download]')).toBeNull();
    vi.runAllTimers();
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:orders');
    vi.unstubAllGlobals();
  });
});
