/**
 * Full-page theming per module. Called by router.js on every navigation.
 *
 * Class lists are written out in full, not built with template strings,
 * so Tailwind's static file scanner can find them in this file's raw text
 * (same reasoning as the safelist comment in tailwind.config.js).
 */
const BODY_THEMES = {
  // Same three colors as the little gradient logo swatch in the sidebar
  // (blue → rust → green, one per module) — reusing it here, very
  // subtly, is what makes the dashboard feel like "the home of all three
  // tools" instead of a plain, disconnected page.
  dashboard: [
    'bg-gradient-to-br',
    'from-image-DEFAULT/10',
    'via-audio-DEFAULT/8',
    'to-pdf-DEFAULT/10',
    'dark:from-image-DEFAULT/15',
    'dark:via-audio-DEFAULT/10',
    'dark:to-pdf-DEFAULT/15',
  ],
  // Multiple stops, but all in the blue family (no violet) — high-contrast
  // navy at the top, fading down through the mid and light blue shades to
  // the neutral surface color at the bottom.
  image: [
    'bg-gradient-to-b',
    'from-image-DEFAULT/30',
    'via-image-light/25',
    'to-surface-light',
    'dark:from-image-navy/80',
    'dark:via-image-DEFAULT/40',
    'dark:to-surface',
  ],
  audio: ['bg-gradient-to-b', 'from-audio-light/25', 'to-surface-light', 'dark:from-audio-DEFAULT/20', 'dark:to-surface'],
  pdf: ['bg-gradient-to-b', 'from-pdf-light/25', 'to-surface-light', 'dark:from-pdf-DEFAULT/20', 'dark:to-surface'],
};

const TITLE_COLOR = {
  dashboard: ['text-ink-light', 'dark:text-ink'],
  image: ['text-image-DEFAULT'],
  audio: ['text-audio-DEFAULT'],
  pdf: ['text-pdf-DEFAULT'],
};

// Flattened, de-duplicated list of every class any theme might apply, so we
// can cleanly remove "whatever was there before" without tracking state.
const ALL_BODY_CLASSES = [...new Set(Object.values(BODY_THEMES).flat())];
const ALL_TITLE_CLASSES = [...new Set(Object.values(TITLE_COLOR).flat())];

/**
 * @param {string} routeId - 'dashboard' | 'image' | 'audio' | 'pdf'
 */
export function applyPageTheme(routeId) {
  const bodyClasses = BODY_THEMES[routeId] ?? BODY_THEMES.dashboard;
  const titleClasses = TITLE_COLOR[routeId] ?? TITLE_COLOR.dashboard;

  document.body.classList.remove(...ALL_BODY_CLASSES);
  document.body.classList.add(...bodyClasses);

  const titleEl = document.getElementById('page-title');
  if (titleEl) {
    titleEl.classList.remove(...ALL_TITLE_CLASSES);
    titleEl.classList.add(...titleClasses);
  }
}