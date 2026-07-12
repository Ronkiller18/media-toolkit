import { el, formatBytes, stripExtension } from '../../utils/dom.js';
import { downloadBlob } from '../../utils/download.js';
import { getAllPageThumbnails } from '../../utils/pdfThumbnail.js';
import { createProgressBar } from '../../components/ProgressBar.js';

/**
 * Page-level editor for a single PDF: rotate individual pages, mark pages
 * for deletion, or split the file apart (by a page range, or into one PDF
 * per page). Unlike Merge (which combines whole files), everything here
 * operates on the pages *inside* one file.
 *
 * @param {File} file
 * @param {string} accentColor
 * @returns {HTMLElement}
 */
export function createPageEditor(file, accentColor) {
  const statusEl = el('p', { className: 'text-sm text-ink-muted' }, ['Rendering pages…']);
  const gridEl = el('div', { className: 'grid grid-cols-3 sm:grid-cols-5 gap-3 mt-3' }, []);

  /** @type {{ pageIndex: number, rotation: number, marked: boolean, canvas: HTMLCanvasElement }[]} */
  let pages = [];

  getAllPageThumbnails(file)
    .then((canvases) => {
      pages = canvases.map((canvas, pageIndex) => ({ pageIndex, rotation: 0, marked: false, canvas }));
      statusEl.textContent = `${pages.length} page${pages.length === 1 ? '' : 's'} — click a page to mark it for deletion, or use ⟳ to rotate it.`;
      renderGrid();
      rangeToInput.placeholder = String(pages.length);
    })
    .catch((err) => {
      console.error("Couldn't render this PDF's pages:", err);
      statusEl.textContent = "Couldn't read this PDF's pages. It may be corrupted or password-protected.";
    });

  function renderGrid() {
    const cells = pages.map((p) => {
      p.canvas.style.transform = `rotate(${p.rotation}deg)`;
      p.canvas.className = 'w-full h-auto transition-transform';

      const overlay = p.marked
        ? el('div', { className: 'absolute inset-0 bg-black/60 flex items-center justify-center text-white text-2xl rounded' }, ['✕'])
        : el('div', {}, []);

      const frame = el(
        'div',
        {
          className: 'relative rounded overflow-hidden border-2 cursor-pointer',
          style: p.marked ? 'border-color: var(--accent)' : 'border-color: transparent',
          onClick: () => {
            p.marked = !p.marked;
            renderGrid();
          },
        },
        [p.canvas, overlay]
      );

      const rotateButton = el(
        'button',
        {
          type: 'button',
          className: 'chip-button px-2 py-0.5 text-xs',
          onClick: (e) => {
            e.stopPropagation();
            p.rotation = (p.rotation + 90) % 360;
            renderGrid();
          },
        },
        ['⟳ Rotate']
      );

      return el('div', {}, [
        frame,
        el('div', { className: 'flex items-center justify-between mt-1' }, [
          el('span', { className: 'text-xs text-ink-muted' }, [`Page ${p.pageIndex + 1}`]),
          rotateButton,
        ]),
      ]);
    });
    gridEl.replaceChildren(...cells);
  }

  // ---- Apply rotations + deletions, export one PDF ----------------------
  const applyButton = el(
    'button',
    {
      type: 'button',
      className: 'px-4 py-2 rounded-md text-sm font-medium text-white transition-opacity hover:opacity-90',
      style: 'background-color: var(--accent)',
      onClick: handleApplyChanges,
    },
    ['Apply changes & export PDF']
  );
  const applyResultEl = el('p', { className: 'mt-2 text-sm text-ink-muted' }, []);

  async function handleApplyChanges() {
    const keptPages = pages.filter((p) => !p.marked);
    if (keptPages.length === 0) {
      applyResultEl.textContent = 'Every page is marked for deletion — nothing would be left to export.';
      return;
    }

    applyButton.disabled = true;
    applyButton.textContent = 'Exporting…';
    try {
      const { PDFDocument, degrees } = await import('pdf-lib');
      const sourceBytes = await file.arrayBuffer();
      const sourcePdf = await PDFDocument.load(sourceBytes);
      const outputPdf = await PDFDocument.create();

      const copiedPages = await outputPdf.copyPages(sourcePdf, keptPages.map((p) => p.pageIndex));
      copiedPages.forEach((page, i) => {
        const rotation = keptPages[i].rotation;
        if (rotation !== 0) page.setRotation(degrees(rotation));
        outputPdf.addPage(page);
      });

      const bytes = await outputPdf.save();
      const blob = new Blob([bytes], { type: 'application/pdf' });
      const filename = `${stripExtension(file.name)}-edited.pdf`;

      applyResultEl.textContent = `${keptPages.length} of ${pages.length} pages kept — ${formatBytes(blob.size)}`;
      downloadBlob(blob, filename);
    } catch (err) {
      console.error('Applying page changes failed:', err);
      applyResultEl.textContent = 'Something went wrong exporting this PDF. Check the browser console and try again.';
    } finally {
      applyButton.disabled = false;
      applyButton.textContent = 'Apply changes & export PDF';
    }
  }

  // ---- Split by page range ------------------------------------------------
  const rangeFromInput = el('input', {
    type: 'number',
    min: '1',
    placeholder: '1',
    className: 'w-16 px-2 py-1 text-sm rounded-md border border-surface-borderLight dark:border-surface-border',
  });
  const rangeToInput = el('input', {
    type: 'number',
    min: '1',
    className: 'w-16 px-2 py-1 text-sm rounded-md border border-surface-borderLight dark:border-surface-border',
  });
  const rangeButton = el(
    'button',
    { type: 'button', className: 'chip-button', onClick: handleSplitRange },
    ['Extract range & export PDF']
  );
  const rangeResultEl = el('p', { className: 'mt-2 text-sm text-ink-muted' }, []);

  async function handleSplitRange() {
    const from = Number(rangeFromInput.value) || 1;
    const to = Number(rangeToInput.value) || pages.length;
    if (from < 1 || to > pages.length || from > to) {
      rangeResultEl.textContent = `Enter a valid range between 1 and ${pages.length}.`;
      return;
    }

    rangeButton.disabled = true;
    rangeButton.textContent = 'Extracting…';
    try {
      const { PDFDocument, degrees } = await import('pdf-lib');
      const sourceBytes = await file.arrayBuffer();
      const sourcePdf = await PDFDocument.load(sourceBytes);
      const outputPdf = await PDFDocument.create();

      const indices = [];
      for (let i = from - 1; i <= to - 1; i++) indices.push(i);
      const copiedPages = await outputPdf.copyPages(sourcePdf, indices);
      copiedPages.forEach((page, i) => {
        const rotation = pages[indices[i]].rotation;
        if (rotation !== 0) page.setRotation(degrees(rotation));
        outputPdf.addPage(page);
      });

      const bytes = await outputPdf.save();
      const blob = new Blob([bytes], { type: 'application/pdf' });
      const filename = `${stripExtension(file.name)}-pages-${from}-${to}.pdf`;

      rangeResultEl.textContent = `Extracted pages ${from}–${to} → ${formatBytes(blob.size)}`;
      downloadBlob(blob, filename);
    } catch (err) {
      console.error('Range extraction failed:', err);
      rangeResultEl.textContent = 'Something went wrong extracting this range. Check the browser console and try again.';
    } finally {
      rangeButton.disabled = false;
      rangeButton.textContent = 'Extract range & export PDF';
    }
  }

  // ---- Split into one PDF per page -----------------------------------------
  const splitEveryButton = el(
    'button',
    { type: 'button', className: 'chip-button', onClick: handleSplitEveryPage },
    ['Split into one PDF per page']
  );
  const splitEveryResultEl = el('p', { className: 'mt-2 text-sm text-ink-muted' }, []);
  const splitEveryProgress = createProgressBar(accentColor);

  async function handleSplitEveryPage() {
    if (pages.length === 0) return;

    splitEveryButton.disabled = true;
    splitEveryButton.textContent = 'Splitting…';
    try {
      const { PDFDocument, degrees } = await import('pdf-lib');
      const sourceBytes = await file.arrayBuffer();
      const sourcePdf = await PDFDocument.load(sourceBytes);
      const baseName = stripExtension(file.name);

      // A single page rarely needs zipping — only reach for JSZip (and pay
      // its download cost) when there's actually more than one file to
      // bundle together.
      if (pages.length === 1) {
        const outputPdf = await PDFDocument.create();
        const [copiedPage] = await outputPdf.copyPages(sourcePdf, [0]);
        if (pages[0].rotation !== 0) copiedPage.setRotation(degrees(pages[0].rotation));
        outputPdf.addPage(copiedPage);
        const bytes = await outputPdf.save();
        downloadBlob(new Blob([bytes], { type: 'application/pdf' }), `${baseName}-page-1.pdf`);
        splitEveryResultEl.textContent = 'Exported 1 page.';
        return;
      }

      const { default: JSZip } = await import('jszip');
      const zip = new JSZip();
      for (const [i, p] of pages.entries()) {
        const outputPdf = await PDFDocument.create();
        const [copiedPage] = await outputPdf.copyPages(sourcePdf, [p.pageIndex]);
        if (p.rotation !== 0) copiedPage.setRotation(degrees(p.rotation));
        outputPdf.addPage(copiedPage);
        const bytes = await outputPdf.save();
        zip.file(`${baseName}-page-${p.pageIndex + 1}.pdf`, bytes);
        splitEveryProgress.setProgress(((i + 1) / pages.length) * 100);
      }
      const zipBlob = await zip.generateAsync({ type: 'blob' });
      downloadBlob(zipBlob, `${baseName}-split-pages.zip`);
      splitEveryResultEl.textContent = `Exported ${pages.length} single-page PDFs as a ZIP.`;
    } catch (err) {
      console.error('Splitting into individual pages failed:', err);
      splitEveryResultEl.textContent = 'Something went wrong splitting this PDF. Check the browser console and try again.';
    } finally {
      splitEveryProgress.reset();
      splitEveryButton.disabled = false;
      splitEveryButton.textContent = 'Split into one PDF per page';
    }
  }

  const workspace = el('div', { style: `--accent: ${accentColor}` }, [
    statusEl,
    gridEl,
    el('div', { className: 'grid grid-cols-1 md:grid-cols-3 gap-4 mt-6' }, [
      el('div', { className: 'card p-4' }, [
        el('h4', { className: 'font-display font-semibold text-sm mb-2' }, ['Rotate & delete']),
        el('p', { className: 'text-xs text-ink-muted mb-2' }, ['Click a page above to mark it for deletion.']),
        applyButton,
        applyResultEl,
      ]),
      el('div', { className: 'card p-4' }, [
        el('h4', { className: 'font-display font-semibold text-sm mb-2' }, ['Split by page range']),
        el('div', { className: 'flex items-center gap-2' }, [rangeFromInput, el('span', {}, ['–']), rangeToInput]),
        el('div', { className: 'mt-2' }, [rangeButton]),
        rangeResultEl,
      ]),
      el('div', { className: 'card p-4' }, [
        el('h4', { className: 'font-display font-semibold text-sm mb-2' }, ['Split every page']),
        el('p', { className: 'text-xs text-ink-muted mb-2' }, ['One PDF per page, bundled as a ZIP.']),
        splitEveryButton,
        splitEveryProgress.element,
        splitEveryResultEl,
      ]),
    ]),
  ]);

  workspace._cleanup = () => {};

  return workspace;
}