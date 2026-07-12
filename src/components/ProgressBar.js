import { el } from '../utils/dom.js';

/**
 * A simple determinate progress bar. Hidden by default — call setProgress()
 * to reveal it and update its fill, reset() to hide it again once an
 * operation finishes (success or failure).
 *
 * @param {string} accentColor
 * @returns {{ element: HTMLElement, setProgress: (percent: number) => void, reset: () => void }}
 */
export function createProgressBar(accentColor) {
  const fill = el('div', {
    className: 'h-full rounded-full transition-[width] duration-150',
    style: `background-color: ${accentColor}; width: 0%`,
  });
  const track = el('div', { className: 'hidden mt-2 h-1.5 w-full rounded-full bg-surface-light dark:bg-surface overflow-hidden' }, [fill]);

  function setProgress(percent) {
    track.classList.remove('hidden');
    fill.style.width = `${Math.min(100, Math.max(0, percent))}%`;
  }

  function reset() {
    track.classList.add('hidden');
    fill.style.width = '0%';
  }

  return { element: track, setProgress, reset };
}