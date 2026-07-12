/**
 * Create a DOM element with attributes and children in one call.
 * Avoids repetitive `document.createElement` / `setAttribute` chains.
 *
 * @param {string} tag
 * @param {Object} [attrs] - attribute map; `className` and `dataset` supported specially
 * @param {(Node|string)[]} [children]
 * @returns {HTMLElement}
 */
export function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);

  for (const [key, value] of Object.entries(attrs)) {
    if (key === 'className') {
      node.className = value;
    } else if (key === 'dataset') {
      Object.assign(node.dataset, value);
    } else if (key.startsWith('on') && typeof value === 'function') {
      node.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (value !== undefined && value !== null) {
      node.setAttribute(key, value);
    }
  }

  for (const child of children) {
    node.append(child instanceof Node ? child : document.createTextNode(child));
  }

  return node;
}

/** Replace all children of a container with new content. */
export function mount(container, node) {
  container.replaceChildren(node);
}

/**
 * Human-readable file size, e.g. 1536000 -> "1.5 MB".
 * @param {number} bytes
 */
export function formatBytes(bytes) {
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  const value = bytes / Math.pow(1024, i);
  return `${value.toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

/** Strip the extension off a filename, e.g. "photo.jpg" -> "photo". */
export function stripExtension(filename) {
  const idx = filename.lastIndexOf('.');
  return idx === -1 ? filename : filename.slice(0, idx);
}