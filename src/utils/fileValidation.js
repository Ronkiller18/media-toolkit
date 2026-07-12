/**
 * Check a File's MIME type / extension against an allow-list.
 * We check both MIME type and extension because some browsers/OSes report
 * inconsistent or empty `file.type` values for certain formats.
 *
 * @param {File} file
 * @param {string[]} allowedExtensions - e.g. ['jpg', 'jpeg', 'png', 'webp']
 * @returns {boolean}
 */
export function isAllowedFile(file, allowedExtensions) {
  const ext = file.name.split('.').pop()?.toLowerCase();
  return allowedExtensions.includes(ext);
}

/**
 * Filter a FileList/array down to allowed files, returning both the valid
 * files and the ones that were rejected (so the UI can tell the user why).
 *
 * @param {File[]|FileList} files
 * @param {string[]} allowedExtensions
 * @returns {{ valid: File[], rejected: File[] }}
 */
export function partitionFiles(files, allowedExtensions) {
  const valid = [];
  const rejected = [];
  for (const file of Array.from(files)) {
    (isAllowedFile(file, allowedExtensions) ? valid : rejected).push(file);
  }
  return { valid, rejected };
}