import Cropper from 'cropperjs';
import 'cropperjs/dist/cropper.css';
import { el, formatBytes, stripExtension } from '../../utils/dom.js';
import { downloadBlob } from '../../utils/download.js';
import { getItem, setItem, STORAGE_KEYS } from '../../services/storage.js';

// Maps the format dropdown's chosen MIME type to a file extension, so the
// downloaded filename actually matches what's inside it (e.g. converting
// to WEBP shouldn't leave you with a file still named "photo.jpg").
const MIME_TO_EXTENSION = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

/**
 * Build an interactive crop workspace for a single image file: crop box,
 * resize inputs, quality selector, format converter, and an apply/download
 * step with a before/after size comparison.
 *
 * Cropper.js works on top of a real <img> element that's already in the
 * page — it doesn't crop anything itself, it just draws a draggable
 * selection box over the image. We only get real pixel data out of it
 * later, via cropper.getCroppedCanvas().
 *
 * @param {File} file
 * @param {string} accentColor - hex color for this module, from theme-colors.js
 * @param {Object} [options]
 * @param {(blob: Blob, filename: string) => void} [options.onApplied] - called
 *   every time the user successfully applies an edit, so a parent component
 *   (e.g. a batch queue) can track results without this file needing to
 *   know anything about queues or ZIPs itself.
 * @returns {HTMLElement} a container element with a `_cleanup()` method
 *   attached, which the caller MUST run before discarding this workspace
 *   (it destroys the Cropper instance and revokes the object URL — skip
 *   this and every image you crop leaks memory until the page reloads).
 */
export function createCropWorkspace(file, accentColor, { onApplied } = {}) {
  // createObjectURL gives the <img> tag a URL that points directly at the
  // file's bytes already sitting in memory — no reading/base64-encoding
  // the whole file ourselves, no network request, nothing leaves the device.
  const objectUrl = URL.createObjectURL(file);

  const img = el('img', {
    src: objectUrl,
    className: 'block max-w-full',
    alt: `Preview of ${file.name}`,
  });

  const imgWrapper = el(
    'div',
    { className: 'max-h-[420px] overflow-hidden rounded-lg bg-black/10 dark:bg-black/30' },
    [img]
  );

  /** @type {Cropper|null} */
  let cropper = null;

  // Tracks the crop box's own width/height ratio so the width/height number
  // inputs can keep each other in sync when "maintain aspect ratio" is on.
  // Updated every time the user drags/resizes the crop box.
  let cropAspectRatio = null;

  // ---- Resize controls -----------------------------------------------
  const widthInput = el('input', {
    type: 'number',
    min: '1',
    placeholder: 'Auto',
    className: 'w-24 px-2 py-1.5 text-sm rounded-md border border-surface-borderLight dark:border-surface-border bg-transparent',
    oninput: () => syncDimensions('width'),
  });
  const heightInput = el('input', {
    type: 'number',
    min: '1',
    placeholder: 'Auto',
    className: 'w-24 px-2 py-1.5 text-sm rounded-md border border-surface-borderLight dark:border-surface-border bg-transparent',
    oninput: () => syncDimensions('height'),
  });
  const maintainAspectCheckbox = el('input', { type: 'checkbox', checked: 'true', className: 'accent-current' });

  function syncDimensions(changed) {
    if (!maintainAspectCheckbox.checked || !cropAspectRatio) return;
    if (changed === 'width' && widthInput.value) {
      heightInput.value = Math.round(Number(widthInput.value) / cropAspectRatio);
    } else if (changed === 'height' && heightInput.value) {
      widthInput.value = Math.round(Number(heightInput.value) * cropAspectRatio);
    }
  }

  // ---- Quality control -------------------------------------------------
  const qualitySelect = el(
    'select',
    { className: 'px-2 py-1.5 text-sm rounded-md border border-surface-borderLight dark:border-surface-border' },
    [100, 90, 80, 70, 60].map((pct) =>
      el('option', { value: String(pct / 100) }, [pct === 100 ? '100% (no compression)' : `${pct}%`])
    )
  );
  const qualityHint = el('p', { className: 'text-xs text-ink-muted mt-1' }, []);

  // ---- Format control ---------------------------------------------------
  const formatSelect = el('select', {
    className: 'px-2 py-1.5 text-sm rounded-md border border-surface-borderLight dark:border-surface-border',
    onchange: () => {
      updateQualityAvailability();
      saveSettings();
    },
  }, [
    el('option', { value: 'original' }, ['Keep original format']),
    el('option', { value: 'image/jpeg' }, ['JPG']),
    el('option', { value: 'image/png' }, ['PNG']),
    el('option', { value: 'image/webp' }, ['WEBP']),
  ]);

  // Remembers the last quality/format you picked across visits — resize
  // and crop mode stay per-image (there's no sensible "last used" value
  // for those), but quality/format are genuine standing preferences.
  const savedSettings = getItem(STORAGE_KEYS.IMAGE_SETTINGS, {});
  if (savedSettings.quality) qualitySelect.value = savedSettings.quality;
  if (savedSettings.format) formatSelect.value = savedSettings.format;

  function saveSettings() {
    setItem(STORAGE_KEYS.IMAGE_SETTINGS, { quality: qualitySelect.value, format: formatSelect.value });
  }
  qualitySelect.addEventListener('change', saveSettings);

  /** Resolve the "Keep original" choice down to a real MIME type. */
  function resolveMimeType() {
    return formatSelect.value === 'original' ? file.type || 'image/png' : formatSelect.value;
  }

  // PNG is always lossless — the quality slider has no effect on it, so we
  // disable it rather than let it silently do nothing.
  function updateQualityAvailability() {
    const isPng = resolveMimeType() === 'image/png';
    qualitySelect.disabled = isPng;
    qualitySelect.classList.toggle('opacity-50', isPng);
    qualityHint.textContent = isPng
      ? 'PNG is always lossless — quality has no effect.'
      : 'Lower quality = smaller file, more visible compression artifacts.';
  }
  updateQualityAvailability();

  const controlsPanel = el('div', { className: 'flex flex-wrap gap-6 mt-4 p-4 rounded-lg bg-surface-light/60 dark:bg-surface/60' }, [
    el('div', {}, [
      el('label', { className: 'block text-xs font-medium text-ink-muted mb-1' }, ['Resize (px)']),
      el('div', { className: 'flex items-center gap-2' }, [
        widthInput,
        el('span', { className: 'text-ink-muted' }, ['×']),
        heightInput,
      ]),
      el('label', { className: 'flex items-center gap-1.5 mt-1.5 text-xs text-ink-muted' }, [
        maintainAspectCheckbox,
        'Maintain aspect ratio',
      ]),
    ]),
    el('div', {}, [
      el('label', { className: 'block text-xs font-medium text-ink-muted mb-1' }, ['Quality']),
      qualitySelect,
      qualityHint,
    ]),
    el('div', {}, [
      el('label', { className: 'block text-xs font-medium text-ink-muted mb-1' }, ['Format']),
      formatSelect,
    ]),
  ]);

  // ---- Apply / download ---------------------------------------------
  const applyButton = el(
    'button',
    {
      type: 'button',
      className:
        'mt-4 px-4 py-2 rounded-md text-sm font-medium text-white opacity-50 cursor-not-allowed transition-opacity',
      style: 'background-color: var(--accent)',
      disabled: 'true',
      onClick: handleApply,
    },
    ['Apply & download']
  );

  // ---- Before/after comparison (built once, populated after Apply) ----
  const beforeThumb = el('img', {
    src: objectUrl,
    className: 'w-24 h-24 object-cover rounded-md border border-surface-borderLight dark:border-surface-border',
    alt: 'Original',
  });
  const afterThumb = el('img', {
    className: 'w-24 h-24 object-cover rounded-md border-2',
    style: 'border-color: var(--accent)',
    alt: 'Result',
  });
  const sizeChangeBadge = el('p', { className: 'text-sm font-semibold' }, []);
  const sizeDetailEl = el('p', { className: 'text-xs text-ink-muted mt-0.5' }, []);
  const downloadAgainButton = el(
    'button',
    {
      type: 'button',
      className: 'text-xs font-medium hover:underline mt-1',
      style: 'color: var(--accent)',
      onClick: () => lastResult && downloadBlob(lastResult.blob, lastResult.filename),
    },
    ['Download again']
  );

  /** @type {{ blob: Blob, filename: string }|null} */
  let lastResult = null;
  // Tracks the object URL behind afterThumb so we can revoke the *previous*
  // one each time the user re-applies with different settings — otherwise
  // every click of "Apply" would leak another URL.
  let lastResultUrl = null;

  const comparisonPanel = el('div', { className: 'hidden mt-4 items-center gap-4' }, [
    el('div', { className: 'text-center' }, [
      beforeThumb,
      el('p', { className: 'text-xs text-ink-muted mt-1' }, ['Original']),
    ]),
    el('div', { className: 'text-xl text-ink-muted', 'aria-hidden': 'true' }, ['→']),
    el('div', { className: 'text-center' }, [
      afterThumb,
      el('p', { className: 'text-xs text-ink-muted mt-1' }, ['Result']),
    ]),
    el('div', { className: 'ml-2' }, [sizeChangeBadge, sizeDetailEl, downloadAgainButton]),
  ]);

  // Cropper needs the image to actually be loaded (real pixel dimensions
  // known) before it can lay out its crop box correctly. If we called
  // `new Cropper(img, ...)` immediately, it'd run before the browser has
  // finished fetching the image data, and the crop box would be sized wrong.
  img.addEventListener(
    'load',
    () => {
      cropper = new Cropper(img, {
        viewMode: 1, // keep the crop box from being dragged outside the image
        autoCropArea: 0.9, // start with a crop box covering 90% of the image
        background: false,
        responsive: true,
        crop(event) {
          // Fires continuously while the user drags/resizes the crop box.
          // We use it only to keep our aspect-ratio bookkeeping current —
          // we don't touch the width/height inputs here so we don't fight
          // the user while they're actively dragging.
          const { width, height } = event.detail;
          if (width > 0 && height > 0) cropAspectRatio = width / height;
        },
      });
      applyButton.disabled = false;
      applyButton.classList.remove('opacity-50', 'cursor-not-allowed');
      applyButton.classList.add('hover:opacity-90');
    },
    { once: true }
  );

  /**
   * Read the pixels inside the current crop selection out onto a new
   * canvas (optionally resized), encode it at the chosen quality/format,
   * show a before/after size comparison, and trigger a download.
   */
  async function handleApply() {
    if (!cropper) return;

    applyButton.disabled = true;
    applyButton.textContent = 'Processing…';

    // Cropper.js can resize as part of reading out the crop — pass target
    // dimensions straight in rather than cropping first and scaling after
    // in a second manual canvas step.
    const targetWidth = widthInput.value ? Number(widthInput.value) : undefined;
    const targetHeight = heightInput.value ? Number(heightInput.value) : undefined;
    const canvas = cropper.getCroppedCanvas(
      targetWidth && targetHeight ? { width: targetWidth, height: targetHeight } : undefined
    );

    const mimeType = resolveMimeType();
    const quality = Number(qualitySelect.value); // ignored by the browser for PNG — see updateQualityAvailability()

    // canvas.toBlob() is callback-based, not Promise-based — wrap it so we
    // can `await` it like everything else here.
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, mimeType, quality));

    const percentChange = Math.round((1 - blob.size / file.size) * 100);
    const changeLabel = percentChange > 0 ? `${percentChange}% smaller` : `${Math.abs(percentChange)}% larger`;

    const extension = MIME_TO_EXTENSION[mimeType] ?? 'png';
    const filename = `${stripExtension(file.name)}-edited.${extension}`;

    // Revoke the previous result's preview URL before creating a new one —
    // otherwise re-applying with different settings repeatedly leaks a URL
    // per click.
    if (lastResultUrl) URL.revokeObjectURL(lastResultUrl);
    lastResultUrl = URL.createObjectURL(blob);
    afterThumb.src = lastResultUrl;

    sizeChangeBadge.textContent = changeLabel;
    sizeChangeBadge.style.color = percentChange > 0 ? 'var(--accent)' : '';
    sizeDetailEl.textContent = `${formatBytes(file.size)} → ${formatBytes(blob.size)}`;
    comparisonPanel.classList.remove('hidden');
    comparisonPanel.classList.add('flex');

    lastResult = { blob, filename };
    downloadBlob(blob, filename);
    onApplied?.(blob, filename);

    applyButton.disabled = false;
    applyButton.textContent = 'Apply & download';
  }

  /** @param {number} ratio - width/height, e.g. 1 for square, NaN for free */
  function setAspectRatio(ratio) {
    cropper?.setAspectRatio(ratio);
  }

  const modeButtonEls = [];
  function modeButton(label, ratio) {
    const button = el(
      'button',
      {
        type: 'button',
        className: 'chip-button',
        'aria-pressed': 'false',
        onClick: () => {
          setAspectRatio(ratio);
          modeButtonEls.forEach((b) => b.setAttribute('aria-pressed', String(b === button)));
        },
      },
      [label]
    );
    modeButtonEls.push(button);
    return button;
  }

  // ---- Custom aspect ratio ------------------------------------------------
  const customW = el('input', {
    type: 'number',
    min: '1',
    placeholder: 'W',
    className: 'w-12 px-1.5 py-1 text-sm rounded-md border border-surface-borderLight dark:border-surface-border text-center',
    onkeydown: (e) => e.key === 'Enter' && applyCustomRatio(),
  });
  const customH = el('input', {
    type: 'number',
    min: '1',
    placeholder: 'H',
    className: 'w-12 px-1.5 py-1 text-sm rounded-md border border-surface-borderLight dark:border-surface-border text-center',
    onkeydown: (e) => e.key === 'Enter' && applyCustomRatio(),
  });
  const customApplyButton = el('button', { type: 'button', className: 'chip-button', 'aria-pressed': 'false', onClick: applyCustomRatio }, ['Use']);
  modeButtonEls.push(customApplyButton);

  function applyCustomRatio() {
    const w = Number(customW.value);
    const h = Number(customH.value);
    if (w > 0 && h > 0) {
      setAspectRatio(w / h);
      modeButtonEls.forEach((b) => b.setAttribute('aria-pressed', String(b === customApplyButton)));
    }
  }

  const customGroup = el('div', { className: 'flex items-center gap-1' }, [customW, el('span', { className: 'text-ink-muted' }, [':']), customH, customApplyButton]);

  const modeButtons = el('div', { className: 'flex flex-wrap items-center gap-2 mb-3' }, [
    modeButton('Free', NaN),
    modeButton('Square (1:1)', 1),
    modeButton('Widescreen (16:9)', 16 / 9),
    customGroup,
  ]);

  const workspace = el('div', { style: `--accent: ${accentColor}` }, [
    modeButtons,
    imgWrapper,
    controlsPanel,
    applyButton,
    comparisonPanel,
  ]);

  workspace._cleanup = () => {
    cropper?.destroy();
    URL.revokeObjectURL(objectUrl);
    if (lastResultUrl) URL.revokeObjectURL(lastResultUrl);
  };

  return workspace;
}