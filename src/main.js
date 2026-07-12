import './styles/main.css';
import { initTheme, toggleTheme } from './services/theme.js';
import { initRouter } from './router.js';

// Apply the saved/preferred theme immediately, before the router renders
// anything, so there's no flash of the wrong theme.
initTheme();

document.getElementById('theme-toggle').addEventListener('click', toggleTheme);

initRouter(document.getElementById('app'));