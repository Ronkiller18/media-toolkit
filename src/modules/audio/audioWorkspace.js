import { FFmpeg } from '@ffmpeg/ffmpeg';
import { fetchFile, toBlobURL } from '@ffmpeg/util';
import coreURL from '@ffmpeg/core?url';
import wasmURL from '@ffmpeg/core/wasm?url';
import WaveSurfer from 'wavesurfer.js';
import RegionsPlugin from 'wavesurfer.js/dist/plugins/regions.esm.js';
import TimelinePlugin from 'wavesurfer.js/dist/plugins/timeline.esm.js';
import ZoomPlugin from 'wavesurfer.js/dist/plugins/zoom.esm.js';
import { el, formatBytes, stripExtension } from '../../utils/dom.js';
import { downloadBlob } from '../../utils/download.js';
import { createProgressBar } from '../../components/ProgressBar.js';
import { getItem, setItem, STORAGE_KEYS } from '../../services/storage.js';

/** @type {Promise<FFmpeg>|null} */
let ffmpegLoadingPromise = null;

// FFmpeg's 'progress' event fires against the ONE shared instance, not
// per-operation — since only one operation realistically runs at a time
// in this UI, we register the listener once and let whichever operation
// is currently in flight claim it via this slot, then release it when done.
/** @type {((percent: number) => void)|null} */
let activeProgressCallback = null;

function getFFmpeg() {
  if (!ffmpegLoadingPromise) {
    const instance = new FFmpeg();
    instance.on('progress', ({ progress }) => {
      // FFmpeg's progress can occasionally report slightly over 1, or be
      // NaN for very short operations — clamp so the bar never glitches.
      const percent = Number.isFinite(progress) ? Math.min(100, Math.max(0, progress * 100)) : 0;
      activeProgressCallback?.(percent);
    });
    ffmpegLoadingPromise = (async () => {
      const [blobCoreURL, blobWasmURL] = await Promise.all([
        toBlobURL(coreURL, 'text/javascript'),
        toBlobURL(wasmURL, 'application/wasm'),
      ]);
      await instance.load({ coreURL: blobCoreURL, wasmURL: blobWasmURL });
      return instance;
    })().catch((err) => {
      ffmpegLoadingPromise = null;
      throw err;
    });
  }
  return ffmpegLoadingPromise;
}

function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60).toString().padStart(2, '0');
  return `${m}:${s}`;
}

/**
 * Creates a self-contained "here's your result" panel: an inline audio
 * player so you can actually listen before committing, plus Download /
 * Discard buttons. Both Compress and Remove-Sections use one of these —
 * factored out once instead of duplicated twice.
 */
function createResultPreview() {
  let objectUrl = null;
  let pending = null; // { blob, filename, onDownload }

  const audioEl = el('audio', { controls: 'true', className: 'w-full mt-2' });
  const statusEl = el('p', { className: 'text-sm text-ink-muted mb-2' }, []);

  const downloadButton = el(
    'button',
    {
      type: 'button',
      className: 'mt-2 px-3 py-1.5 rounded-md text-sm font-medium text-white transition-opacity hover:opacity-90',
      style: 'background-color: var(--accent)',
      onClick: () => {
        if (!pending) return;
        downloadBlob(pending.blob, pending.filename);
        pending.onDownload?.();
      },
    },
    ['Download']
  );
  const discardButton = el(
    'button',
    {
      type: 'button',
      className:
        'mt-2 ml-2 px-3 py-1.5 rounded-md text-sm font-medium border border-surface-borderLight dark:border-surface-border hover:bg-surface-light dark:hover:bg-surface',
      onClick: () => hide(),
    },
    ['Discard, make changes']
  );

  const container = el('div', { className: 'hidden mt-3 p-3 rounded-lg bg-surface-light/60 dark:bg-surface/60' }, [
    statusEl,
    audioEl,
    el('div', {}, [downloadButton, discardButton]),
  ]);

  function show(blob, filename, statusText, onDownload) {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = URL.createObjectURL(blob);
    audioEl.src = objectUrl;
    statusEl.textContent = statusText;
    pending = { blob, filename, onDownload };
    container.classList.remove('hidden');
  }

  function hide() {
    container.classList.add('hidden');
    pending = null;
  }

  function cleanup() {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }

  return { element: container, show, hide, cleanup };
}

/**
 * @param {File} file
 * @param {string} accentColor
 * @param {Object} [options]
 * @param {(blob: Blob, filename: string) => void} [options.onApplied]
 * @returns {HTMLElement}
 */
export function createAudioWorkspace(file, accentColor, { onApplied } = {}) {
  const objectUrl = URL.createObjectURL(file);

  // Video containers (MP4/MOV/WEBM) get treated as "extract audio from
  // video" rather than "compress audio" purely for labeling — the actual
  // FFmpeg command is nearly identical either way, since encoding to an
  // .mp3 container inherently drops any video stream. Detecting this just
  // lets the UI tell you honestly what's about to happen.
  const isVideo = file.type.startsWith('video/') || /\.(mp4|mov|webm)$/i.test(file.name);

  const waveformContainer = el('div', { className: 'rounded-lg bg-black/10 dark:bg-black/30 p-4' });
  const waveformErrorEl = el('p', { className: 'hidden text-xs text-audio-DEFAULT mt-2' }, [
    "Couldn't generate a waveform preview for this file — extraction/compression below will still work, you just won't get the visual scrubber or section removal for it.",
  ]);

  const wavesurfer = WaveSurfer.create({
    container: waveformContainer,
    url: objectUrl,
    waveColor: `${accentColor}55`,
    progressColor: accentColor,
    height: 140, // taller than before — more room to see the wave under a region and to grab handles precisely
    cursorColor: '#9A9DA6', // deliberately neutral, not the accent color, so it reads as distinct from region handles
    cursorWidth: 1,
  });

  wavesurfer.on('error', (err) => {
    console.warn('WaveSurfer could not decode this file for preview:', err);
    waveformErrorEl.classList.remove('hidden');
  });

  // Timeline plugin draws the time ruler (tick marks + mm:ss labels)
  // beneath the waveform — it renders itself, no extra container needed.
  wavesurfer.registerPlugin(
    TimelinePlugin.create({ height: 16, style: { color: '#9A9DA6', fontSize: '10px' } })
  );

  // Zoom plugin adds scroll-wheel zooming directly on the waveform. We
  // also add explicit buttons below since scroll-to-zoom alone is easy to
  // miss — not everyone tries scrolling on a waveform.
  wavesurfer.registerPlugin(ZoomPlugin.create({ scale: 0.5, maxZoom: 400 }));

  let baselinePxPerSec = 50;
  let currentZoom = null;
  /** Rough estimate of this file's overall bitrate — file size and duration are
   *  both known facts; the audio track's own bitrate specifically isn't
   *  something we can read directly without deeper inspection, but this
   *  total-file estimate is enough to warn against picking something way
   *  higher than the source ever needed. */
  let sourceApproxKbps = null;
  wavesurfer.on('ready', () => {
    const duration = wavesurfer.getDuration();
    if (duration > 0) {
      baselinePxPerSec = waveformContainer.clientWidth / duration;
      sourceApproxKbps = Math.round((file.size * 8) / duration / 1000);
      updateBitrateHint();
    }
  });

  function applyZoom(multiplier) {
    currentZoom = Math.max(10, Math.min((currentZoom ?? baselinePxPerSec) * multiplier, 1000));
    wavesurfer.zoom(currentZoom);
  }
  function resetZoom() {
    currentZoom = baselinePxPerSec;
    wavesurfer.zoom(currentZoom);
  }

  const playButton = el(
    'button',
    { type: 'button', className: 'chip-button', onClick: () => wavesurfer.playPause() },
    ['▶ Play / Pause']
  );
  const zoomInButton = el('button', { type: 'button', className: 'chip-button', onClick: () => applyZoom(1.5) }, ['🔍+ Zoom in']);
  const zoomOutButton = el('button', { type: 'button', className: 'chip-button', onClick: () => applyZoom(1 / 1.5) }, ['🔍− Zoom out']);
  const zoomResetButton = el('button', { type: 'button', className: 'chip-button', onClick: resetZoom }, ['Reset zoom']);

  // ---- Section-removal regions ------------------------------------------
  const regionsPlugin = wavesurfer.registerPlugin(RegionsPlugin.create());
  regionsPlugin.enableDragSelection({ color: `${accentColor}33` });

  // Two modes sharing the same waveform/regions plumbing:
  // 'keep'   — exactly one region marks what to KEEP (fast, -c copy export)
  // 'remove' — any number of regions mark sections to CUT OUT (requires
  //            re-encoding, since the kept audio is no longer continuous)
  let mode = 'remove';
  /** @type {import('wavesurfer.js/dist/plugins/regions.esm.js').Region[]} */
  let markedSections = [];
  /** @type {import('wavesurfer.js/dist/plugins/regions.esm.js').Region|null} */
  let keepRegion = null;

  const regionHandleStyle = {
    left: { width: '6px', backgroundColor: accentColor, cursor: 'ew-resize' },
    right: { width: '6px', backgroundColor: accentColor, cursor: 'ew-resize' },
  };

  /**
   * Shrinks a region so it only covers the middle band of the waveform's
   * height instead of the full height — you can see the actual audio
   * peaks above and below it, which makes lining the edges up with a
   * specific sound much easier. Uses the region's own DOM element
   * directly (WaveSurfer exposes it as `.element`) rather than a
   * hardcoded external CSS selector, since that's more robust to
   * internal markup changing between WaveSurfer versions.
   */
  function shrinkRegionElement(region) {
    if (!region.element) return;
    region.element.style.top = '25%';
    region.element.style.height = '50%';
  }

  function attachRegionBehavior(region) {
    region.setOptions?.({ handleStyle: regionHandleStyle });
    shrinkRegionElement(region);
    region.on('update', () => shrinkRegionElement(region));
    region.on('dblclick', (e) => {
      e?.stopPropagation?.();
      region.remove();
    });
  }

  const sectionsListEl = el('div', { className: 'space-y-1.5 mt-2' }, []);
  const noSectionsHint = el('p', { className: 'text-xs text-ink-muted mt-2' }, [
    'Click and drag anywhere on the waveform to mark a section to remove. Double-click a marked section, or use × below, to undo it. Use the zoom buttons above to pin down exact edges.',
  ]);
  const keepRangeLabel = el('p', { className: 'hidden text-xs text-ink-muted mt-2' }, []);

  function refreshSectionsList() {
    if (markedSections.length === 0) {
      sectionsListEl.replaceChildren();
      noSectionsHint.classList.remove('hidden');
      return;
    }
    noSectionsHint.classList.add('hidden');

    const sorted = [...markedSections].sort((a, b) => a.start - b.start);
    const rows = sorted.map((region) =>
      el('div', { className: 'flex items-center justify-between text-xs bg-surface-light/60 dark:bg-surface/60 rounded-md px-2.5 py-1.5' }, [
        el('span', {}, [`${formatTime(region.start)} – ${formatTime(region.end)}`]),
        el(
          'button',
          { type: 'button', className: 'font-medium hover:underline', style: 'color: var(--accent)', onClick: () => region.remove() },
          ['× Remove']
        ),
      ])
    );
    sectionsListEl.replaceChildren(...rows);
  }

  function refreshKeepLabel() {
    if (!keepRegion) {
      keepRangeLabel.classList.add('hidden');
      return;
    }
    keepRangeLabel.classList.remove('hidden');
    keepRangeLabel.textContent = `Keeping: ${formatTime(keepRegion.start)} – ${formatTime(keepRegion.end)} (${formatTime(keepRegion.end - keepRegion.start)} long). Drag the handles to adjust.`;
  }

  regionsPlugin.on('region-created', (region) => {
    attachRegionBehavior(region);
    if (mode === 'keep') {
      // Only one region makes sense in this mode — replace, don't stack.
      if (keepRegion && keepRegion !== region) keepRegion.remove();
      keepRegion = region;
      refreshKeepLabel();
    } else {
      markedSections.push(region);
      refreshSectionsList();
    }
  });
  regionsPlugin.on('region-updated', () => {
    if (mode === 'keep') refreshKeepLabel();
    else refreshSectionsList();
  });
  regionsPlugin.on('region-removed', (region) => {
    if (keepRegion === region) {
      keepRegion = null;
      refreshKeepLabel();
    }
    markedSections = markedSections.filter((r) => r !== region);
    refreshSectionsList();
  });

  /** Wipes every region regardless of mode — used when switching modes or clearing. */
  function clearAllRegions() {
    for (const region of [...markedSections, ...(keepRegion ? [keepRegion] : [])]) region.remove();
  }

  const clearAllButton = el(
    'button',
    { type: 'button', className: 'text-xs font-medium hover:underline mt-2', style: 'color: var(--accent)', onClick: clearAllRegions },
    ['Clear all sections']
  );

  // ---- Mode toggle --------------------------------------------------------
  const keepModeButton = el('button', { type: 'button', className: 'chip-button', 'aria-pressed': 'false' }, ['Trim to one range']);
  const removeModeButton = el('button', { type: 'button', className: 'chip-button', 'aria-pressed': 'true' }, ['Remove multiple sections']);

  function setMode(newMode) {
    if (mode === newMode) return;
    clearAllRegions();
    mode = newMode;
    keepModeButton.setAttribute('aria-pressed', String(mode === 'keep'));
    removeModeButton.setAttribute('aria-pressed', String(mode === 'remove'));
    keepPanel.classList.toggle('hidden', mode !== 'keep');
    removePanel.classList.toggle('hidden', mode !== 'remove');

    if (mode === 'keep') {
      const duration = wavesurfer.getDuration();
      if (duration > 0) {
        regionsPlugin.addRegion({ start: duration * 0.1, end: duration * 0.9, color: `${accentColor}33`, drag: true, resize: true });
      }
    }
  }
  keepModeButton.addEventListener('click', () => setMode('keep'));
  removeModeButton.addEventListener('click', () => setMode('remove'));
  const modeToggle = el('div', { className: 'flex gap-2 mb-3' }, [keepModeButton, removeModeButton]);

  // ---- Trim to one kept range (fast, -c copy) ----------------------------
  const trimButton = el(
    'button',
    {
      type: 'button',
      className: 'mt-1 px-4 py-2 rounded-md text-sm font-medium border transition-colors',
      style: 'border-color: var(--accent); color: var(--accent)',
      onClick: handleTrimToRange,
    },
    ['Trim to selection & preview']
  );
  const trimErrorEl = el('p', { className: 'mt-2 text-sm text-audio-DEFAULT' }, []);
  const trimProgress = createProgressBar(accentColor);
  const trimPreview = createResultPreview();

  async function handleTrimToRange() {
    trimErrorEl.textContent = '';
    if (!keepRegion) {
      trimErrorEl.textContent = 'Drag on the waveform to mark the range you want to keep.';
      return;
    }

    trimButton.disabled = true;
    trimButton.textContent = 'Loading FFmpeg… (first time only, ~25MB)';

    try {
      const ffmpeg = await getFFmpeg();
      trimButton.textContent = 'Trimming…';
      activeProgressCallback = (percent) => trimProgress.setProgress(percent);

      const inputExt = file.name.split('.').pop() || 'mp3';
      const inputName = `trim-input.${inputExt}`;
      const outputName = `trim-output.${inputExt}`;

      await ffmpeg.writeFile(inputName, await fetchFile(file));
      // -c copy: cut, don't re-encode — fast and lossless, since this
      // extracts one continuous slice of the existing compressed data.
      // Multiple non-adjacent sections (the other mode) can't do this,
      // which is why that path needs the heavier filter_complex/concat
      // approach instead.
      await ffmpeg.exec(['-i', inputName, '-ss', String(keepRegion.start), '-to', String(keepRegion.end), '-c', 'copy', outputName]);
      const data = await ffmpeg.readFile(outputName);
      await ffmpeg.deleteFile(inputName);
      await ffmpeg.deleteFile(outputName);

      const blob = new Blob([data.buffer], { type: file.type || 'audio/mpeg' });
      const filename = `${stripExtension(file.name)}-trimmed.${inputExt}`;

      trimPreview.show(blob, filename, `Trimmed to ${formatTime(keepRegion.end - keepRegion.start)} (${formatBytes(blob.size)})`, () =>
        onApplied?.(blob, filename)
      );
    } catch (err) {
      console.error('Audio trim failed:', err);
      trimErrorEl.textContent = 'Something went wrong trimming this file. Check the browser console for details and try again.';
    } finally {
      activeProgressCallback = null;
      trimProgress.reset();
      trimButton.disabled = false;
      trimButton.textContent = 'Trim to selection & preview';
    }
  }

  const keepPanel = el('div', { className: 'hidden' }, [keepRangeLabel, trimButton, trimProgress.element, trimErrorEl, trimPreview.element]);
  const removePanel = el('div', {}, []);

  // ---- Compress whole file ----------------------------------------------
  const bitrateSelect = el(
    'select',
    { className: 'px-2 py-1.5 text-sm rounded-md border border-surface-borderLight dark:border-surface-border' },
    [320, 192, 128, 64].map((kbps) => el('option', { value: String(kbps) }, [`${kbps} kbps`]))
  );
  bitrateSelect.value = String(getItem(STORAGE_KEYS.AUDIO_SETTINGS, {}).bitrate ?? 192);
  bitrateSelect.addEventListener('change', () => {
    setItem(STORAGE_KEYS.AUDIO_SETTINGS, { bitrate: Number(bitrateSelect.value) });
  });
  const bitrateHintEl = el('p', { className: 'text-xs text-ink-muted mt-1' }, []);

  function updateBitrateHint() {
    const chosen = Number(bitrateSelect.value);
    if (sourceApproxKbps === null) {
      bitrateHintEl.textContent = 'Lower bitrate = smaller file, more compression artifacts.';
      return;
    }
    if (chosen > sourceApproxKbps) {
      bitrateHintEl.textContent = `Heads up: this file's own bitrate is roughly ~${sourceApproxKbps} kbps — choosing ${chosen} kbps won't add quality back, only file size. ${sourceApproxKbps} kbps or lower actually compresses it.`;
    } else {
      bitrateHintEl.textContent = `Lower bitrate = smaller file, more compression artifacts. (Source is roughly ~${sourceApproxKbps} kbps.)`;
    }
  }
  bitrateSelect.addEventListener('change', updateBitrateHint);
  updateBitrateHint();

  const compressButton = el(
    'button',
    {
      type: 'button',
      className: 'mt-3 px-4 py-2 rounded-md text-sm font-medium text-white transition-opacity hover:opacity-90',
      style: 'background-color: var(--accent)',
      onClick: handleCompress,
    },
    [isVideo ? 'Extract audio & preview' : 'Compress & preview']
  );
  const compressErrorEl = el('p', { className: 'mt-2 text-sm text-audio-DEFAULT' }, []);
  const compressProgress = createProgressBar(accentColor);
  const compressPreview = createResultPreview();

  async function handleCompress() {
    compressErrorEl.textContent = '';
    compressButton.disabled = true;
    compressButton.textContent = 'Loading FFmpeg… (first time only, ~25MB)';

    try {
      const ffmpeg = await getFFmpeg();
      compressButton.textContent = isVideo ? 'Extracting audio…' : 'Compressing…';
      activeProgressCallback = (percent) => compressProgress.setProgress(percent);

      const inputExt = file.name.split('.').pop() || 'mp3';
      const inputName = `input.${inputExt}`;
      const outputName = 'output.mp3';

      await ffmpeg.writeFile(inputName, await fetchFile(file));
      // -vn ("no video") and an explicit MP3 codec are technically
      // redundant when the output is a .mp3 file — MP3 can't hold a video
      // stream anyway, so FFmpeg would drop it automatically. Being
      // explicit here means the command says exactly what it does
      // instead of relying on that implicit behavior, and it protects us
      // if this code is ever adapted to output a container (like .m4a)
      // that COULD hold video and wouldn't drop it on its own.
      await ffmpeg.exec(['-i', inputName, '-vn', '-acodec', 'libmp3lame', '-b:a', `${bitrateSelect.value}k`, outputName]);
      const data = await ffmpeg.readFile(outputName);
      await ffmpeg.deleteFile(inputName);
      await ffmpeg.deleteFile(outputName);

      const blob = new Blob([data.buffer], { type: 'audio/mpeg' });
      const filename = isVideo
        ? `${stripExtension(file.name)}-audio-${bitrateSelect.value}kbps.mp3`
        : `${stripExtension(file.name)}-${bitrateSelect.value}kbps.mp3`;
      const percentChange = Math.round((1 - blob.size / file.size) * 100);
      const changeLabel = percentChange > 0 ? `${percentChange}% smaller` : `${Math.abs(percentChange)}% larger`;
      const summary = isVideo
        ? `Extracted audio: ${formatBytes(blob.size)} (from a ${formatBytes(file.size)} video)`
        : `Original: ${formatBytes(file.size)} → Result: ${formatBytes(blob.size)} (${changeLabel})`;

      compressPreview.show(blob, filename, summary, () => onApplied?.(blob, filename));
    } catch (err) {
      console.error('Audio compression failed:', err);
      compressErrorEl.textContent = 'Something went wrong compressing this file. Check the browser console for details and try again.';
    } finally {
      activeProgressCallback = null;
      compressProgress.reset();
      compressButton.disabled = false;
      compressButton.textContent = isVideo ? 'Extract audio & preview' : 'Compress & preview';
    }
  }

  // ---- Remove marked sections --------------------------------------------
  const removeSectionsButton = el(
    'button',
    {
      type: 'button',
      className: 'mt-3 px-4 py-2 rounded-md text-sm font-medium border transition-colors',
      style: 'border-color: var(--accent); color: var(--accent)',
      onClick: handleRemoveSections,
    },
    ['Remove marked sections & preview']
  );
  const removalErrorEl = el('p', { className: 'mt-2 text-sm text-audio-DEFAULT' }, []);
  const removalProgress = createProgressBar(accentColor);
  const removalPreview = createResultPreview();

  async function handleRemoveSections() {
    removalErrorEl.textContent = '';
    if (markedSections.length === 0) return;

    removeSectionsButton.disabled = true;
    removeSectionsButton.textContent = 'Loading FFmpeg… (first time only, ~25MB)';

    try {
      const duration = wavesurfer.getDuration();
      const sorted = [...markedSections].sort((a, b) => a.start - b.start);

      const keepRanges = [];
      let cursor = 0;
      for (const region of sorted) {
        if (region.start > cursor) keepRanges.push([cursor, region.start]);
        cursor = Math.max(cursor, region.end);
      }
      if (cursor < duration) keepRanges.push([cursor, duration]);

      if (keepRanges.length === 0) {
        removalErrorEl.textContent = 'The marked sections cover the entire track — nothing would be left to export.';
        return;
      }

      const ffmpeg = await getFFmpeg();
      removeSectionsButton.textContent = 'Processing…';
      activeProgressCallback = (percent) => removalProgress.setProgress(percent);

      const inputExt = file.name.split('.').pop() || 'mp3';
      const inputName = `cut-input.${inputExt}`;
      const outputName = 'cut-output.mp3';
      await ffmpeg.writeFile(inputName, await fetchFile(file));

      const filterParts = keepRanges.map(
        ([start, end], i) => `[0:a]atrim=start=${start}:end=${end},asetpts=PTS-STARTPTS[a${i}]`
      );
      const concatInputs = keepRanges.map((_, i) => `[a${i}]`).join('');
      const filterComplex = `${filterParts.join(';')};${concatInputs}concat=n=${keepRanges.length}:v=0:a=1[outa]`;

      await ffmpeg.exec([
        '-i',
        inputName,
        '-filter_complex',
        filterComplex,
        '-map',
        '[outa]',
        '-acodec',
        'libmp3lame',
        '-b:a',
        `${bitrateSelect.value}k`,
        outputName,
      ]);
      const data = await ffmpeg.readFile(outputName);
      await ffmpeg.deleteFile(inputName);
      await ffmpeg.deleteFile(outputName);

      const blob = new Blob([data.buffer], { type: 'audio/mpeg' });
      const filename = `${stripExtension(file.name)}-edited.mp3`;
      const sectionWord = markedSections.length === 1 ? 'section' : 'sections';

      removalPreview.show(blob, filename, `Removed ${markedSections.length} ${sectionWord} → ${formatBytes(blob.size)}`, () =>
        onApplied?.(blob, filename)
      );
    } catch (err) {
      console.error('Section removal failed:', err);
      removalErrorEl.textContent = 'Something went wrong removing these sections. Check the browser console for details and try again.';
    } finally {
      activeProgressCallback = null;
      removalProgress.reset();
      removeSectionsButton.disabled = false;
      removeSectionsButton.textContent = 'Remove marked sections & preview';
    }
  }

  // ---- Layout -------------------------------------------------------------
  const workspace = el('div', { style: `--accent: ${accentColor}` }, [
    el('div', { className: 'flex flex-wrap gap-2' }, [playButton, zoomInButton, zoomOutButton, zoomResetButton]),
    el('div', { className: 'mt-3' }, [waveformContainer, waveformErrorEl]),
    isVideo
      ? el('p', { className: 'text-xs text-ink-muted mt-2' }, [
          'This is a video file — the tools below work on its audio track and always export as MP3; the video itself is not modified or re-encoded.',
        ])
      : el('div', {}, []),
    el('div', { className: 'grid grid-cols-1 md:grid-cols-2 gap-4 mt-4' }, [
      el('div', { className: 'card p-5' }, [
        el('h3', { className: 'font-display font-semibold mb-1' }, [isVideo ? 'Extract audio from video' : 'Compress whole file']),
        el('label', { className: 'block text-xs font-medium text-ink-muted mb-1' }, ['Bitrate']),
        bitrateSelect,
        bitrateHintEl,
        compressButton,
        compressProgress.element,
        compressErrorEl,
        compressPreview.element,
      ]),
      el('div', { className: 'card p-5' }, [
        el('h3', { className: 'font-display font-semibold mb-1' }, ['Trim / remove sections']),
        modeToggle,
        keepPanel,
        removePanel,
      ]),
    ]),
  ]);

  // removePanel starts empty (defined earlier, before these elements
  // existed) — fill it in now that everything it needs has been built.
  removePanel.append(noSectionsHint, sectionsListEl, clearAllButton, removeSectionsButton, removalProgress.element, removalErrorEl, removalPreview.element);

  workspace._cleanup = () => {
    wavesurfer.destroy();
    URL.revokeObjectURL(objectUrl);
    compressPreview.cleanup();
    removalPreview.cleanup();
    trimPreview.cleanup();
  };

  return workspace;
}