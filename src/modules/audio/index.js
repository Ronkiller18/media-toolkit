import { el, formatBytes } from '../../utils/dom.js';
import { createDropzone } from '../../components/Dropzone.js';
import { MODULE_COLORS } from '../../theme-colors.js';
import { createAudioWorkspace } from './audioWorkspace.js';

// Phase 3, step 1: waveform preview + bitrate compression. Trimming and
// video-to-MP3 extraction come next. Single file at a time for now, same
// as the Image module's first step — batch queue can follow once the
// full feature set exists here too.

const ACCENT = MODULE_COLORS.audio.DEFAULT;

/**
 * @returns {HTMLElement}
 */
export function render() {
  const messagesEl = el('div', { className: 'space-y-2 mt-4' }, []);
  const workspaceSlot = el('div', { className: 'mt-6' }, []);

  let activeWorkspace = null;

  const dropzone = createDropzone({
    acceptedExtensions: ['mp3', 'wav', 'aac', 'm4a', 'mp4', 'mov', 'webm'],
    acceptAttr: 'audio/*,video/mp4,video/quicktime,video/webm',
    label: 'Drop audio or video here or click to browse',
    hint: 'MP3, WAV, AAC, M4A — or MP4/MOV/WEBM to extract audio',
    accentColor: ACCENT,
    onFiles: (files) => openFile(files[0]),
    onRejected: (files) => showRejected(files, messagesEl),
  });

  const uploadPanel = el(
    'div',
    { className: 'card p-6', style: `border-top: 3px solid ${ACCENT}` },
    [
      el('h2', { className: 'font-display font-semibold text-lg mb-1' }, ['Upload audio or video']),
      el('p', { className: 'text-sm text-ink-muted mb-4' }, [
        'Compress bitrate, trim on a waveform, or extract audio from video.',
      ]),
      dropzone,
      messagesEl,
    ]
  );

  const fileNameEl = el('span', { className: 'text-sm font-medium truncate' }, []);
  const compactBar = el(
    'div',
    { className: 'card flex items-center justify-between gap-4 px-4 py-3', style: `border-top: 3px solid ${ACCENT}` },
    [
      fileNameEl,
      el(
        'button',
        {
          type: 'button',
          className: 'text-sm font-medium hover:underline shrink-0',
          style: `color: ${ACCENT}`,
          onClick: showUploadPanel,
        },
        ['Change file']
      ),
    ]
  );

  const root = el('div', { className: 'max-w-3xl' }, [uploadPanel, workspaceSlot]);

  function openFile(file) {
    activeWorkspace?._cleanup();
    messagesEl.replaceChildren();
    activeWorkspace = createAudioWorkspace(file, ACCENT);
    workspaceSlot.replaceChildren(activeWorkspace);
    fileNameEl.textContent = `${file.name} · ${formatBytes(file.size)}`;
    root.replaceChildren(compactBar, workspaceSlot);
  }

  function showUploadPanel() {
    activeWorkspace?._cleanup();
    activeWorkspace = null;
    workspaceSlot.replaceChildren();
    root.replaceChildren(uploadPanel, workspaceSlot);
  }

  root._cleanup = () => {
    activeWorkspace?._cleanup();
  };

  return root;
}

function showRejected(files, container) {
  for (const file of files) {
    container.append(
      el('div', { className: 'text-sm text-image-violet' }, [
        `"${file.name}" isn't a supported audio/video format.`,
      ])
    );
  }
}