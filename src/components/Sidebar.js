import { el } from '../utils/dom.js';

/**
 * Route definitions shared between the sidebar and the router, so adding a
 * new module later means editing this one array, not four different files.
 */
export const ROUTES = [
  { id: 'dashboard', path: '#/', label: 'Dashboard', icon: '⌂', dotClass: 'bg-ink-muted' },
  { id: 'image', path: '#/image', label: 'Image Tools', icon: '🖼', dotClass: 'bg-image-DEFAULT' },
  { id: 'audio', path: '#/audio', label: 'Audio Tools', icon: '♪', dotClass: 'bg-audio-DEFAULT' },
  { id: 'pdf', path: '#/pdf', label: 'PDF Tools', icon: '▤', dotClass: 'bg-pdf-DEFAULT' },
];

/**
 * Render the nav list into the #nav-list container and wire up active-state
 * highlighting. Call `render(currentRouteId)` again whenever the route
 * changes; it's cheap enough to fully re-render on every navigation.
 *
 * @param {HTMLElement} container
 * @returns {(activeId: string) => void} render function
 */
export function initSidebar(container) {
  function render(activeId) {
    const items = ROUTES.map((route) =>
      el(
        'a',
        {
          href: route.path,
          className: 'nav-item',
          dataset: { active: String(route.id === activeId) },
          'aria-current': route.id === activeId ? 'page' : undefined,
        },
        [
          el('span', { className: `nav-dot ${route.dotClass}`, 'aria-hidden': 'true' }, []),
          el('span', {}, [route.icon]),
          el('span', {}, [route.label]),
        ]
      )
    );
    container.replaceChildren(...items);
  }

  return render;
}