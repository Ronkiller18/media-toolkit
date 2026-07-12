import { el, formatBytes } from '../../utils/dom.js';
import { createDropzone } from '../../components/Dropzone.js';
import { downloadBlob } from '../../utils/download.js';
import { MODULE_COLORS } from '../../theme-colors.js';
import { createProgressBar } from '../../components/ProgressBar.js';

// Phase 4, step 1: upload multiple PDFs and merge them, in whatever order
// you arrange them, into one file. Split/rotate/delete-pages (which work
// on a single PDF's individual pages, a different shape of problem) come
// next.

const ACCENT = MODULE_COLORS.pdf.DEFAULT;

/**
 * @returns {HTMLElement}
 */
export function render() {
  const messagesEl = el('div', { className: 'space-y-2 mt-4' }, []);
  const queueListEl = el('div', { className: 'space-y-2 mt-4' }, []);
  const resultPanelEl = el('div', { className: 'hidden mt-4 card p-5' }, []);
  const pageEditorSlot = el('div', { className: 'mt-6' }, []);
  let activePageEditor = null;

  /** @type {{id:number, file:File, pageCount:number|null, thumbnailCanvas:HTMLCanvasElement|null}[]} */
  const queue = [];
  let nextId = 1;
  let resultObjectUrl = null;

  const dropzone = createDropzone({
    acceptedExtensions: ['pdf'],
    acceptAttr: 'application/pdf',
    label: 'Drop PDFs here or click to browse — select several to merge them',
    hint: 'PDF',
    accentColor: ACCENT,
    onFiles: addFiles,
    onRejected: (files) => showRejected(files, messagesEl),
  });

  const uploadPanel = el(
    'div',
    { className: 'card p-6', style: `border-top: 3px solid ${ACCENT}` },
    [
      el('h2', { className: 'font-display font-semibold text-lg mb-1' }, ['Upload PDFs']),
      el('p', { className: 'text-sm text-ink-muted mb-4' }, [
        'Merge, split, rotate, and delete pages. Nothing is uploaded anywhere.',
      ]),
      dropzone,
      messagesEl,
    ]
  );

  const addMoreInput = el('input', {
    type: 'file',
    accept: 'application/pdf',
    multiple: 'true',
    className: 'hidden',
    onchange: (e) => {
      addFiles(Array.from(e.target.files));
      e.target.value = '';
    },
  });

  const mergeButton = el(
    'button',
    {
      type: 'button',
      className:
        'px-4 py-2 rounded-md text-sm font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed',
      style: `background-color: ${ACCENT}`,
      disabled: 'true',
      onClick: handleMerge,
    },
    ['Merge PDFs & preview']
  );
  const mergeProgress = createProgressBar(ACCENT);
  const addMoreButton = el(
    'button',
    {
      type: 'button',
      className: 'text-sm font-medium hover:underline shrink-0',
      style: `color: ${ACCENT}`,
      onClick: () => addMoreInput.click(),
    },
    ['+ Add more PDFs']
  );

  const compactBar = el(
    'div',
    { className: 'card flex items-center justify-between gap-4 px-4 py-3 flex-wrap', style: `border-top: 3px solid ${ACCENT}` },
    [
      el('span', { className: 'text-sm font-medium' }, ['Your PDFs']),
      el('div', { className: 'flex items-center gap-4' }, [addMoreButton, addMoreInput]),
    ]
  );

  const root = el('div', { className: 'max-w-3xl' }, [uploadPanel, messagesEl]);

  function refreshRoot() {
    const header = queue.length === 0 ? uploadPanel : compactBar;
    const children = [header, messagesEl];
    if (queue.length > 0) children.push(queueListEl, mergeButton, mergeProgress.element, resultPanelEl, pageEditorSlot);
    root.replaceChildren(...children);
  }

  /** @param {File[]} files */
  async function addFiles(files) {
    for (const file of files) {
      const item = { id: nextId++, file, pageCount: null, thumbnailCanvas: null };
      queue.push(item);
    }
    refreshRoot();
    renderQueueList(); // show filenames immediately, thumbnails arrive async below
    updateMergeButton();

    // Rendering a PDF thumbnail takes a moment (pdf.js has to parse the
    // file and rasterize a page) — we don't want adding 5 files to block
    // on all 5 finishing before anything appears. Each one renders
    // independently and the list re-renders as each result comes in.
    // pdf.js (used inside getPdfPreview) is a substantial library — we
    // only fetch it the moment someone actually drops a PDF, not just for
    // opening this page. Repeated import() calls with the same specifier
    // reuse the already-fetched module, so this isn't re-downloaded per file.
    const { getPdfPreview } = await import('../../utils/pdfThumbnail.js');
    for (const item of queue) {
      if (item.pageCount !== null) continue; // already has a preview
      getPdfPreview(item.file)
        .then(({ pageCount, thumbnailCanvas }) => {
          item.pageCount = pageCount;
          item.thumbnailCanvas = thumbnailCanvas;
          renderQueueList();
        })
        .catch((err) => {
          console.error(`Couldn't preview "${item.file.name}":`, err);
          item.pageCount = -1; // marks "failed to read" without blocking the rest of the queue
          renderQueueList();
        });
    }
  }

  function moveItem(id, direction) {
    const index = queue.findIndex((q) => q.id === id);
    const swapWith = index + direction;
    if (index === -1 || swapWith < 0 || swapWith >= queue.length) return;
    [queue[index], queue[swapWith]] = [queue[swapWith], queue[index]];
    renderQueueList();
  }

  function removeItem(id) {
    const index = queue.findIndex((q) => q.id === id);
    if (index === -1) return;
    queue.splice(index, 1);
    if (queue.length === 0) {
      refreshRoot();
    } else {
      renderQueueList();
      updateMergeButton();
    }
  }

  function renderQueueList() {
    const rows = queue.map((item, index) => {
      const thumb = item.thumbnailCanvas
        ? item.thumbnailCanvas
        : el('div', { className: 'w-10 h-14 rounded bg-black/10 dark:bg-black/30 flex items-center justify-center text-xs text-ink-muted' }, [
            item.pageCount === -1 ? '!' : '…',
          ]);
      thumb.className = (thumb.className || '') + ' rounded border border-surface-borderLight dark:border-surface-border shrink-0';

      const pageLabel =
        item.pageCount === null ? 'Reading…' : item.pageCount === -1 ? "Couldn't read this file" : `${item.pageCount} page${item.pageCount === 1 ? '' : 's'}`;

      return el('div', { className: 'card flex items-center gap-3 p-3' }, [
        el('span', { className: 'text-xs text-ink-muted w-5 text-center shrink-0' }, [String(index + 1)]),
        thumb,
        el('div', { className: 'flex-1 min-w-0' }, [
          el('p', { className: 'text-sm font-medium truncate' }, [item.file.name]),
          el('p', { className: 'text-xs text-ink-muted' }, [`${formatBytes(item.file.size)} · ${pageLabel}`]),
        ]),
        el('div', { className: 'flex items-center gap-1 shrink-0' }, [
          el('button', { type: 'button', className: 'chip-button px-2 py-1', onClick: () => openPageEditor(item) }, ['Edit pages']),
          el('button', { type: 'button', className: 'chip-button px-2 py-1', disabled: index === 0 ? 'true' : undefined, onClick: () => moveItem(item.id, -1) }, ['↑']),
          el('button', { type: 'button', className: 'chip-button px-2 py-1', disabled: index === queue.length - 1 ? 'true' : undefined, onClick: () => moveItem(item.id, 1) }, ['↓']),
          el('button', { type: 'button', className: 'chip-button px-2 py-1', onClick: () => removeItem(item.id) }, ['× Remove']),
        ]),
      ]);
    });
    queueListEl.replaceChildren(...rows);
  }

  function updateMergeButton() {
    mergeButton.disabled = queue.length < 2;
    mergeButton.textContent = queue.length < 2 ? 'Add at least 2 PDFs to merge' : `Merge ${queue.length} PDFs & preview`;
  }

  async function handleMerge() {
    if (queue.length < 2) return;

    mergeButton.disabled = true;
    mergeButton.textContent = 'Merging…';
    resultPanelEl.classList.add('hidden');

    try {
      // PDF-lib works with actual PDF document objects, not files — we
      // load each one, then copy its pages (in the order you arranged
      // them above) into one brand-new document.
      // pdf-lib is only needed for the actual merge operation, not for
      // uploading or previewing files — deferred here the same way
      // JSZip is deferred until someone clicks "Download all as ZIP" in
      // the Image module.
      const { PDFDocument } = await import('pdf-lib');
      const mergedPdf = await PDFDocument.create();
      let totalPages = 0;
      for (const [i, item] of queue.entries()) {
        const bytes = await item.file.arrayBuffer();
        const sourcePdf = await PDFDocument.load(bytes);
        const copiedPages = await mergedPdf.copyPages(sourcePdf, sourcePdf.getPageIndices());
        copiedPages.forEach((page) => mergedPdf.addPage(page));
        totalPages += copiedPages.length;
        mergeProgress.setProgress(((i + 1) / queue.length) * 100);
      }

      const mergedBytes = await mergedPdf.save();
      const blob = new Blob([mergedBytes], { type: 'application/pdf' });
      const filename = 'merged.pdf';

      if (resultObjectUrl) URL.revokeObjectURL(resultObjectUrl);
      resultObjectUrl = URL.createObjectURL(blob);

      resultPanelEl.replaceChildren(
        el('h3', { className: 'font-display font-semibold mb-2' }, ['Merged PDF ready']),
        el('p', { className: 'text-sm text-ink-muted mb-3' }, [
          `${queue.length} files combined → ${totalPages} page${totalPages === 1 ? '' : 's'}, ${formatBytes(blob.size)}`,
        ]),
        el('iframe', { src: resultObjectUrl, className: 'w-full h-80 rounded-lg border border-surface-borderLight dark:border-surface-border' }),
        el('div', { className: 'mt-3' }, [
          el(
            'button',
            {
              type: 'button',
              className: 'px-4 py-2 rounded-md text-sm font-medium text-white transition-opacity hover:opacity-90',
              style: `background-color: ${ACCENT}`,
              onClick: () => downloadBlob(blob, filename),
            },
            ['Download merged PDF']
          ),
        ])
      );
      resultPanelEl.classList.remove('hidden');
    } catch (err) {
      console.error('PDF merge failed:', err);
      resultPanelEl.replaceChildren(
        el('p', { className: 'text-sm text-audio-DEFAULT' }, [
          'Something went wrong merging these PDFs. Check the browser console for details and try again.',
        ])
      );
      resultPanelEl.classList.remove('hidden');
    } finally {
      mergeProgress.reset();
      updateMergeButton();
    }
  }

  async function openPageEditor(item) {
    activePageEditor?._cleanup?.();
    pageEditorSlot.replaceChildren(el('p', { className: 'text-sm text-ink-muted' }, ['Loading page editor…']));

    // The page editor (and the pdf.js rendering it depends on) is only
    // fetched once someone actually clicks "Edit pages" — most visits to
    // this module might only ever use Merge, which doesn't need this at all.
    const { createPageEditor } = await import('./pdfPageEditor.js');
    activePageEditor = createPageEditor(item.file, ACCENT);
    pageEditorSlot.replaceChildren(
      el('div', { className: 'card p-5' }, [
        el('h3', { className: 'font-display font-semibold mb-1' }, [`Editing: ${item.file.name}`]),
        activePageEditor,
      ])
    );
  }

  root._cleanup = () => {
    if (resultObjectUrl) URL.revokeObjectURL(resultObjectUrl);
    activePageEditor?._cleanup?.();
  };

  return root;
}

function showRejected(files, container) {
  for (const file of files) {
    container.append(el('div', { className: 'text-sm text-audio-DEFAULT' }, [`"${file.name}" isn't a PDF file.`]));
  }
}