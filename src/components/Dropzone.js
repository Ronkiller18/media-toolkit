import { el } from '../utils/dom.js';
import { partitionFiles } from '../utils/fileValidation.js';

/**
 * Build a drag-and-drop + click-to-browse upload zone.
 *
 * @param {Object} options
 * @param {string[]} options.acceptedExtensions - e.g. ['jpg','png','webp']
 * @param {string} options.acceptAttr - value for the <input accept> attribute, e.g. 'image/*'
 * @param {boolean} [options.multiple=true]
 * @param {string} options.label - main call-to-action text
 * @param {string} options.hint - secondary line, e.g. "JPG, PNG, WEBP — up to 50MB"
 * @param {string} options.accentColor - hex color for this module, from theme-colors.js
 * @param {(files: File[]) => void} options.onFiles - called with accepted files
 * @param {(files: File[]) => void} [options.onRejected] - called with files that failed validation
 * @returns {HTMLElement}
 */
export function createDropzone({
  acceptedExtensions,
  acceptAttr,
  multiple = true,
  label,
  hint,
  accentColor,
  onFiles,
  onRejected,
}) {
  const input = el('input', {
    type: 'file',
    className: 'hidden',
    accept: acceptAttr,
    ...(multiple ? { multiple: 'true' } : {}),
    'aria-hidden': 'true',
    tabindex: '-1',
  });

  const icon = el('div', { className: 'dz-icon text-3xl' }, ['⬆']);
  const labelEl = el('p', { className: 'font-medium text-ink-light dark:text-ink' }, [label]);
  const hintEl = el('p', { className: 'text-xs' }, [hint]);

  const zone = el(
    'div',
    {
      className: 'dropzone',
      style: `--accent: ${accentColor}`,
      role: 'button',
      tabindex: '0',
      'aria-label': `${label}. ${hint}`,
      dataset: { dragActive: 'false' },
      onClick: () => input.click(),
      onKeydown: (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          input.click();
        }
      },
      ondragover: (e) => {
        e.preventDefault();
        zone.dataset.dragActive = 'true';
      },
      ondragleave: () => {
        zone.dataset.dragActive = 'false';
      },
      ondrop: (e) => {
        e.preventDefault();
        zone.dataset.dragActive = 'false';
        handleFiles(e.dataTransfer.files);
      },
    },
    [icon, labelEl, hintEl, input]
  );

  input.addEventListener('change', () => handleFiles(input.files));

  function handleFiles(fileList) {
    if (!fileList || fileList.length === 0) return;
    const { valid, rejected } = partitionFiles(fileList, acceptedExtensions);
    if (valid.length) onFiles(valid);
    if (rejected.length) onRejected?.(rejected);
    input.value = ''; // allow re-selecting the same file later
  }

  return zone;
}