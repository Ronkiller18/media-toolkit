import { getItem, setItem, STORAGE_KEYS } from './storage.js';

const root = document.documentElement;

/**
 * Determine the theme to use on first load: explicit user choice from a
 * previous visit, falling back to the OS-level preference, falling back
 * to dark (this app's default, since long editing/processing sessions
 * are easier on the eyes dark).
 * @returns {'light'|'dark'}
 */
function resolveInitialTheme() {
  const saved = getItem(STORAGE_KEYS.THEME, null);
  if (saved === 'light' || saved === 'dark') return saved;

  const prefersLight = window.matchMedia('(prefers-color-scheme: light)').matches;
  return prefersLight ? 'light' : 'dark';
}

/**
 * Apply a theme to the document and persist the choice.
 * @param {'light'|'dark'} theme
 */
export function applyTheme(theme) {
  root.classList.toggle('dark', theme === 'dark');
  setItem(STORAGE_KEYS.THEME, theme);
  const icon = document.getElementById('theme-icon');
  const toggle = document.getElementById('theme-toggle');
  if (icon) icon.textContent = theme === 'dark' ? '🌙' : '☀️';
  if (toggle) toggle.setAttribute('aria-pressed', String(theme === 'dark'));
}

/** Read the theme currently applied to <html>. */
export function getCurrentTheme() {
  return root.classList.contains('dark') ? 'dark' : 'light';
}

/** Flip between light and dark, persisting the result. */
export function toggleTheme() {
  const next = getCurrentTheme() === 'dark' ? 'light' : 'dark';
  applyTheme(next);
}

/** Call once on app boot, before first paint if possible, to avoid a flash. */
export function initTheme() {
  applyTheme(resolveInitialTheme());
}