/**
 * Saves a file the app fetched (e.g. a CSV export) the way a normal download link would:
 * through a temporary `<a download>` pointing at an object URL.
 *
 * @param {Blob} blob
 * @param {string} filename
 */
export function downloadFile(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.download = filename;
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();
  // Released after the browser has started the download.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
