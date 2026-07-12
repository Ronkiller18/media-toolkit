/**
 * Trigger a browser "Save As" download for a Blob that only exists in
 * memory (never touched a server). We create a temporary <a download> tag,
 * click it programmatically, then clean up.
 *
 * @param {Blob} blob
 * @param {string} filename
 */
export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  // Firefox requires the link to actually be in the DOM for .click() to work
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Give the browser a moment to start the download before we free the URL
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}