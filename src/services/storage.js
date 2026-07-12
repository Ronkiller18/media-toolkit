/**
 * Thin wrapper around localStorage so the rest of the app never touches
 * `window.localStorage` directly. Centralizing it here means:
 *  - one place to change the storage key prefix / versioning later
 *  - JSON parsing/stringifying is handled consistently
 *  - safe no-op behavior in environments where localStorage throws
 *    (e.g. some privacy modes / iframes) instead of crashing the app
 */

const PREFIX = 'mtp:'; // Media Toolkit namespace — kept as "mtp" even after the app's name changed, since changing this string would silently wipe out everyone's already-saved settings/theme choice

/**
 * Read a value from persistent storage.
 * @param {string} key
 * @param {*} fallback - returned if the key doesn't exist or storage is unavailable
 * @returns {*}
 */
export function getItem(key, fallback = null) {
  try {
    const raw = window.localStorage.getItem(PREFIX + key);
    if (raw === null) return fallback;
    return JSON.parse(raw);
  } catch (err) {
    console.warn(`[storage] Could not read "${key}":`, err);
    return fallback;
  }
}

/**
 * Write a value to persistent storage.
 * @param {string} key
 * @param {*} value - must be JSON-serializable
 */
export function setItem(key, value) {
  try {
    window.localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch (err) {
    console.warn(`[storage] Could not write "${key}":`, err);
  }
}

/**
 * Remove a single key.
 * @param {string} key
 */
export function removeItem(key) {
  try {
    window.localStorage.removeItem(PREFIX + key);
  } catch (err) {
    console.warn(`[storage] Could not remove "${key}":`, err);
  }
}

// Well-known keys used across modules, kept here so typos become import errors
// instead of silent bugs.
export const STORAGE_KEYS = {
  THEME: 'theme', // 'light' | 'dark'
  IMAGE_SETTINGS: 'settings:image', // last-used quality/format
  AUDIO_SETTINGS: 'settings:audio', // last-used bitrate
  PDF_SETTINGS: 'settings:pdf',
};