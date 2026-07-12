import { defineConfig } from 'vite';

// GitHub Pages serves the site from a sub-path (username.github.io/repo-name/),
// so we use a relative base rather than an absolute root path.
// Change `base` to '/your-repo-name/' if you deploy under a project page,
// or leave as './' if you build and drop the dist folder in manually.
export default defineConfig({
  base: './',
  // @ffmpeg/ffmpeg spins up a Web Worker internally (`new Worker(...)`).
  // Vite's dependency pre-bundler (esbuild) doesn't understand that
  // pattern inside a third-party package and can end up pointing at a
  // stale/incorrect cached file, causing a "file does not exist" error
  // in dev mode specifically. Excluding these from pre-bundling is the
  // fix documented by the ffmpeg.wasm project itself.
  optimizeDeps: {
    exclude: ['@ffmpeg/ffmpeg', '@ffmpeg/util', '@ffmpeg/core'],
  },
  server: {
    port: 5173,
    open: true,
    // Required later for FFmpeg.wasm's multi-threaded core (SharedArrayBuffer).
    // GitHub Pages can't set these headers for you, so the Audio module
    // will use the single-threaded ffmpeg-core build instead. Keeping this
    // here now so `npm run dev` behaves the same way the deployed site will.
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
    },
  },
  build: {
    outDir: 'dist',
    target: 'esnext',
    sourcemap: true,
  },
});