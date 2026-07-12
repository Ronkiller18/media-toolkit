import { ROUTES, initSidebar } from './components/Sidebar.js';
import { applyPageTheme } from './pageTheme.js';

/**
 * A tiny hash router. We use `#/image` style routes instead of the History
 * API on purpose: GitHub Pages serves static files with no server-side
 * rewrite rules, so a path like `/image` would 404 on refresh unless we
 * added a 404.html redirect trick. Hash routing sidesteps that entirely.
 *
 * Each route entry maps to an async loader so heavy per-module libraries
 * (Cropper.js, FFmpeg.wasm, PDF-lib) are only fetched when the user actually
 * opens that module, not on initial page load.
 */
const routeLoaders = {
  dashboard: () => import('./modules/dashboard.js'),
  image: () => import('./modules/image/index.js'),
  audio: () => import('./modules/audio/index.js'),
  pdf: () => import('./modules/pdf/index.js'),
};

const titles = {
  dashboard: { title: 'Dashboard', subtitle: 'Pick a tool to get started' },
  image: { title: 'Image Tools', subtitle: 'Crop, resize, compress, and convert images' },
  audio: { title: 'Audio Tools', subtitle: 'Compress, trim, and extract audio' },
  pdf: { title: 'PDF Tools', subtitle: 'Merge, split, rotate, and edit PDFs' },
};

function currentRouteId() {
  const hash = window.location.hash || '#/';
  const match = ROUTES.find((r) => r.path === hash);
  return match ? match.id : 'dashboard';
}

/**
 * Wire up hash-change navigation. Renders the initial route immediately,
 * then re-renders on every `hashchange`.
 * @param {HTMLElement} appEl - the <main id="app"> mount point
 */
export function initRouter(appEl) {
  const renderSidebar = initSidebar(document.getElementById('nav-list'));

  // Some modules attach a `_cleanup()` to their root element (e.g. the
  // Image module revokes every queued file's object URL). Without calling
  // it before swapping routes, navigating away doesn't destroy that state —
  // it just becomes unreachable JS that the object URLs it created still
  // outlive, leaking memory for the rest of the session.
  let currentRoot = null;

  async function render() {
    const id = currentRouteId();
    renderSidebar(id);
    applyPageTheme(id);

    const meta = titles[id];
    document.getElementById('page-title').textContent = meta.title;
    document.getElementById('page-subtitle').textContent = meta.subtitle;

    appEl.setAttribute('aria-busy', 'true');
    try {
      const mod = await routeLoaders[id]();
      currentRoot?._cleanup?.();
      currentRoot = mod.render();
      appEl.replaceChildren(currentRoot);
    } catch (err) {
      console.error(`Failed to load module "${id}":`, err);
      appEl.textContent = 'Something went wrong loading this tool. Please refresh and try again.';
    } finally {
      appEl.removeAttribute('aria-busy');
      appEl.focus();
    }
  }

  window.addEventListener('hashchange', render);
  render();
}