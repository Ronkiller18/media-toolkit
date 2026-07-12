import { el, formatBytes } from '../../utils/dom.js';
import { createDropzone } from '../../components/Dropzone.js';
import { partitionFiles } from '../../utils/fileValidation.js';
import { downloadBlob } from '../../utils/download.js';
import { MODULE_COLORS } from '../../theme-colors.js';
import { createCropWorkspace } from './cropWorkspace.js';

const ACCEPTED_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp'];
const ACCENT = MODULE_COLORS.image.DEFAULT;

let nextId = 1;

/**
 * @returns {HTMLElement}
 */
export function render() {
  const messagesEl = el('div', { className: 'space-y-2 mt-4' }, []);
  const queueListEl = el('div', { className: 'flex gap-2 overflow-x-auto pb-1 mt-4' }, []);
  const workspaceSlot = el('div', { className: 'mt-2' }, []);

  /** @type {{id:number, file:File, thumbnailUrl:string, status:'pending'|'done', resultBlob:Blob|null, resultName:string|null}[]} */
  const queue = [];
  let activeWorkspace = null;
  let activeId = null;

  // ---- Header: big dropzone before any file exists, slim bar after ----
  const dropzone = createDropzone({
    acceptedExtensions: ACCEPTED_EXTENSIONS,
    acceptAttr: 'image/jpeg,image/png,image/webp',
    label: 'Drop images here or click to browse — select several at once for batch editing',
    hint: 'JPG, PNG, WEBP',
    accentColor: ACCENT,
    onFiles: addFiles,
    onRejected: (files) => showRejected(files, messagesEl),
  });

  const uploadPanel = el(
    'div',
    { className: 'card p-6', style: `border-top: 3px solid ${ACCENT}` },
    [
      el('h2', { className: 'font-display font-semibold text-lg mb-1' }, ['Upload images']),
      el('p', { className: 'text-sm text-ink-muted mb-4' }, [
        'Crop, resize, compress, and convert format. Nothing is uploaded anywhere.',
      ]),
      dropzone,
    ]
  );

  // Second, hidden file input used by "Add more images" once the big
  // dropzone card is no longer being shown — same validation logic as the
  // dropzone, reused via partitionFiles rather than duplicated.
  const addMoreInput = el('input', {
    type: 'file',
    accept: 'image/jpeg,image/png,image/webp',
    multiple: 'true',
    className: 'hidden',
    onchange: (e) => {
      const { valid, rejected } = partitionFiles(e.target.files, ACCEPTED_EXTENSIONS);
      if (valid.length) addFiles(valid);
      if (rejected.length) showRejected(rejected, messagesEl);
      e.target.value = '';
    },
  });

  const fileNameEl = el('span', { className: 'text-sm font-medium truncate' }, []);
  const zipButton = el(
    'button',
    {
      type: 'button',
      className:
        'text-sm font-medium hover:underline shrink-0 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:no-underline',
      style: `color: ${ACCENT}`,
      disabled: 'true',
      onClick: downloadAllAsZip,
    },
    ['Download all as ZIP']
  );
  const addMoreButton = el(
    'button',
    {
      type: 'button',
      className: 'text-sm font-medium hover:underline shrink-0',
      style: `color: ${ACCENT}`,
      onClick: () => addMoreInput.click(),
    },
    ['+ Add more images']
  );

  const compactBar = el(
    'div',
    {
      className: 'card flex items-center justify-between gap-4 px-4 py-3',
      style: `border-top: 3px solid ${ACCENT}`,
    },
    [fileNameEl, el('div', { className: 'flex items-center gap-4' }, [zipButton, addMoreButton]), addMoreInput]
  );

  const root = el('div', { className: 'max-w-3xl' }, [uploadPanel, messagesEl, workspaceSlot]);

  /** Re-render the top of the page: dropzone card before the first file, slim bar + queue after. */
  function refreshRoot() {
    const header = queue.length === 0 ? uploadPanel : compactBar;
    const children = [header, messagesEl];
    if (queue.length > 0) children.push(queueListEl);
    children.push(workspaceSlot);
    root.replaceChildren(...children);
  }

  /** @param {File[]} files */
  function addFiles(files) {
    const hadNoActiveFile = activeId === null;
    let firstNewItem = null;

    for (const file of files) {
      const item = {
        id: nextId++,
        file,
        thumbnailUrl: URL.createObjectURL(file),
        status: 'pending',
        resultBlob: null,
        resultName: null,
      };
      queue.push(item);
      if (!firstNewItem) firstNewItem = item;
    }

    renderQueueList();
    if (hadNoActiveFile && firstNewItem) {
      openFile(firstNewItem.id);
    } else {
      refreshRoot();
    }
  }

  /** @param {number} id */
  function openFile(id) {
    const item = queue.find((q) => q.id === id);
    if (!item) return;

    activeWorkspace?._cleanup();
    activeId = id;
    activeWorkspace = createCropWorkspace(item.file, ACCENT, {
      onApplied: (blob, filename) => {
        item.status = 'done';
        item.resultBlob = blob;
        item.resultName = filename;
        renderQueueList();
      },
    });
    workspaceSlot.replaceChildren(activeWorkspace);
    fileNameEl.textContent = `${item.file.name} · ${formatBytes(item.file.size)}`;
    renderQueueList();
    refreshRoot();
  }

  function renderQueueList() {
    const chips = queue.map((item) => {
      const isActive = item.id === activeId;
      return el(
        'button',
        {
          type: 'button',
          className: 'flex items-center gap-2 pl-1.5 pr-2.5 py-1.5 rounded-md border text-xs shrink-0 transition-colors',
          style: isActive
            ? `border-color: ${ACCENT}; background-color: color-mix(in srgb, ${ACCENT} 12%, transparent)`
            : 'border-color: transparent',
          onClick: () => openFile(item.id),
        },
        [
          el('img', { src: item.thumbnailUrl, className: 'w-7 h-7 object-cover rounded' }),
          el('span', { className: 'truncate max-w-[110px]' }, [item.file.name]),
          el('span', { className: item.status === 'done' ? 'text-pdf-DEFAULT' : 'text-ink-muted' }, [
            item.status === 'done' ? '✓' : '·',
          ]),
        ]
      );
    });
    queueListEl.replaceChildren(...chips);
    updateZipButton();
  }

  function updateZipButton() {
    const doneCount = queue.filter((q) => q.status === 'done').length;
    zipButton.disabled = doneCount < 2;
    zipButton.textContent = doneCount >= 2 ? `Download all as ZIP (${doneCount})` : 'Download all as ZIP';
  }

  async function downloadAllAsZip() {
    const doneItems = queue.filter((q) => q.status === 'done');
    if (doneItems.length < 2) return;

    zipButton.disabled = true;
    zipButton.textContent = 'Zipping…';

    // JSZip is only fetched the moment someone actually uses batch export —
    // not on module load, not even on a single crop — keeping this
    // dependency out of everyone else's download entirely.
    const { default: JSZip } = await import('jszip');
    const zip = new JSZip();
    for (const item of doneItems) {
      zip.file(item.resultName, item.resultBlob);
    }
    const zipBlob = await zip.generateAsync({ type: 'blob' });
    downloadBlob(zipBlob, 'media-toolkit-images.zip');

    updateZipButton();
  }

  root._cleanup = () => {
    activeWorkspace?._cleanup();
    for (const item of queue) URL.revokeObjectURL(item.thumbnailUrl);
  };

  return root;
}

function showRejected(files, container) {
  for (const file of files) {
    container.append(
      el('div', { className: 'text-sm text-audio-DEFAULT' }, [
        `"${file.name}" isn't a supported image format (JPG, PNG, WEBP only).`,
      ])
    );
  }
}