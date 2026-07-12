import { defineConfig } from 'vite';

// GitHub Pages serves this project's site from a sub-path
// (ronkiller18.github.io/media-toolkit/), so `base` must match that exact
// path. A relative base ('./') can silently break if the URL is ever
// resolved without a trailing slash — the browser then looks for assets
// one directory too high and 404s on all of them. An absolute path here
// is unambiguous regardless of that.
export default defineConfig({
  base: '/media-toolkit/',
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