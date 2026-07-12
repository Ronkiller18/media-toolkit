import { MODULE_COLORS } from './src/theme-colors.js';

/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class', // toggled by adding/removing `dark` on <html>, persisted via localStorage
  content: ['./index.html', './src/**/*.{js,html}'],
  theme: {
    extend: {
      fontFamily: {
        display: ['"Space Grotesk"', 'sans-serif'],
        body: ['Inter', 'sans-serif'],
        mono: ['"IBM Plex Mono"', 'monospace'],
      },
      colors: {
        // Neutral app shell — warm dark slate, not pure black/cream, so the
        // three module accents (below) stay the loudest color in the room.
        surface: {
          light: '#F7F7F5',
          DEFAULT: '#14161A',
          raised: '#1D2024',
          border: '#2A2D33',
          borderLight: '#E4E4E0',
        },
        ink: {
          light: '#14161A',
          DEFAULT: '#E7E7E4',
          muted: '#9A9DA6',
        },
        // Module accent pairs — used consistently for nav chips, active
        // states, progress bars, and each module's workspace so the user
        // always knows which tool they're in without reading a label.
        image: MODULE_COLORS.image,
        audio: MODULE_COLORS.audio,
        pdf: MODULE_COLORS.pdf,
      },
      borderRadius: {
        card: '0.875rem',
      },
    },
  },
  plugins: [],
};