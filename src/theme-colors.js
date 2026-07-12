/**
 * Single source of truth for the three module accent colors. Both
 * tailwind.config.js (for utility classes like bg-image-DEFAULT) and app
 * code that needs a raw hex value (e.g. Dropzone.js's inline CSS custom
 * property) import from here, so the color only has to change in one place.
 */
export const MODULE_COLORS = {
  image: { light: '#7FB2F0', DEFAULT: '#5B7CE8', violet: '#8B6DEF', navy: '#22346B' },
  audio: { light: '#E8935A', DEFAULT: '#C2542D', orange: '#E8792B' },
  pdf: { light: '#A9C7AC', DEFAULT: '#4C7A56', deep: '#375A3F' },
};