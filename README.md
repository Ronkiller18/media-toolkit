# Media Toolkit

Fast, private, browser-based file tools for images, audio, and PDFs. Everything runs client-side — nothing you upload here ever touches a server, because there isn't one.

## What it does

**Image Tools** — crop (free, square, 16:9, or a custom W:H ratio), resize, compress (quality 100–60%, with an honest note when PNG makes quality irrelevant), convert between JPG/PNG/WEBP, batch-upload multiple images, and download everything at once as a ZIP.

**Audio Tools** — compress to a target bitrate, trim to a single kept range or remove several arbitrary sections and stitch the rest back together, extract audio straight out of an MP4/MOV/WEBM video, all with a zoomable waveform and a listen-before-you-download preview.

**PDF Tools** — merge multiple PDFs (drag to reorder first), split by page range or into one file per page, rotate individual pages, delete pages — all with live page thumbnails.

Every long-running operation shows real progress (not just a spinner), your last-used quality/bitrate settings are remembered, and dark/light mode is applied before the page even paints.

## Getting started

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # production build → dist/
npm run preview  # serve that production build locally
```

> If you ever see a dev-server error mentioning `optimizeDeps` or a stale `worker.js`, delete `node_modules/.vite` and restart `npm run dev` — see the comment in `vite.config.js` for why this happens.

## Deploying to GitHub Pages

1. **Automatic (recommended):** push to `main`. `.github/workflows/deploy.yml` builds and publishes `dist/` via GitHub Actions — set your repo's **Settings → Pages → Source → GitHub Actions**.
2. **Manual:** `npm run deploy` (uses `gh-pages` to push `dist/` to a `gh-pages` branch).

If you deploy as a project page (`username.github.io/repo-name`), `vite.config.js`'s `base: './'` already works as-is.

## Architecture

```
src/
├── main.js               # boots theme, then the router
├── router.js              # hash-based routing (#/image, #/audio, #/pdf) + module cleanup
├── pageTheme.js            # per-route page background/title tinting
├── theme-colors.js         # single source of truth for each module's accent color
├── components/
│   ├── Sidebar.js           # nav + route table (ROUTES array)
│   ├── Dropzone.js           # reusable drag-and-drop upload zone
│   └── ProgressBar.js         # reusable determinate progress bar
├── services/
│   ├── theme.js              # dark/light mode
│   └── storage.js             # typed localStorage wrapper + STORAGE_KEYS
├── utils/
│   ├── dom.js                  # el() DOM builder, formatBytes, stripExtension
│   ├── download.js               # trigger a browser download from a Blob
│   ├── fileValidation.js          # extension/MIME allow-list checking
│   └── pdfThumbnail.js             # pdf.js-based page rendering
├── modules/
│   ├── dashboard.js               # home page
│   ├── image/  (index.js, cropWorkspace.js)
│   ├── audio/  (index.js, audioWorkspace.js)
│   └── pdf/    (index.js, pdfPageEditor.js)
└── styles/main.css                  # Tailwind entry + a few hand-written component classes
```

### Why these choices

- **Vanilla JS, no framework.** This app's real job is orchestrating a handful of heavy WASM/JS libraries per module. A framework's reactivity buys little here and adds weight — exactly what a "fast, private" tool shouldn't carry.
- **Hash routing** (`#/image`, not `/image`). GitHub Pages can't rewrite arbitrary paths back to `index.html` on refresh without extra config; hashes need none.
- **Lazy-load everything heavy, at the point it's actually needed — not just per-route.** Every module's route is already lazy (loaded only when you click into it), but several dependencies go one level further: FFmpeg's ~32MB core only fetches when you click Compress/Trim/Extract, not when you open Audio Tools. `pdf-lib` only fetches when you click Merge/Rotate/Split, not when you open PDF Tools. `pdf.js` only fetches once you actually drop a PDF. JSZip only fetches if you actually use a ZIP-download button. Cropper's CSS is scoped to the Image route's own chunk. If you add a new heavy dependency, ask "does *everyone* visiting this page need this, or only someone who clicks this specific button?" — the latter is a `await import(...)` inside that button's handler.
- **One color source of truth** (`theme-colors.js`), imported by both `tailwind.config.js` (for real utility classes) and any JS that needs a raw hex value (like a `--accent` CSS variable for dynamically-styled elements). Never hand-write the same hex twice.

## Known limitations

Being upfront about the corners that were deliberately cut, so nobody's surprised later:

- **FFmpeg runs single-threaded.** Its fastest build needs `SharedArrayBuffer`, which needs response headers GitHub Pages can't set. Traded a bit of speed on very large files for zero-config hosting.
- **Region height in the audio waveform** is shrunk by directly setting `region.element.style` rather than a documented WaveSurfer option (none exists) — fine today, but worth re-checking if WaveSurfer is ever upgraded across a major version.
- **PDF page rotation is absolute, not additive** — `setRotation(90)` sets a page to exactly 90°, it doesn't add 90° to whatever rotation it already had. Correct for the overwhelming majority of PDFs (which start at 0°); could surprise you on an already-rotated source PDF.
- **The audio "source bitrate" hint** is `file size ÷ duration` for the *whole file*, not the audio track's bitrate specifically probed out — good enough to warn against an obviously-too-high choice, not a precise figure.
- **Multi-section audio removal re-encodes** (needed, since the kept audio is no longer one continuous slice); single-range trim uses fast lossless stream copy instead.
- **No true multi-user/cloud sync** — settings persistence is per-browser `localStorage`, not an account system. That's intentional for a "your files never leave your device" tool, just worth naming as a boundary rather than an oversight.

## Adding a new module

The app was built so this is a small, mechanical checklist, not a redesign. No specific fourth module is planned right now — this is just here so that if/when one is wanted, it's a quick add rather than a rebuild.

1. **Pick a color.** Add it to `theme-colors.js`:
   ```js
   export const MODULE_COLORS = {
     // ...existing modules
     newModule: { light: '#...', DEFAULT: '#...', deep: '#...' },
   };
   ```
2. **Register the route.** In `src/components/Sidebar.js`, add an entry to `ROUTES` (id, path, label, icon, dot color class).
3. **Wire the router.** In `src/router.js`, add `newModule: () => import('./modules/newModule/index.js')` to `routeLoaders`, and a title/subtitle entry.
4. **Give it a page theme.** In `src/pageTheme.js`, add a `newModule` entry to `BODY_THEMES` (copy an existing module's pattern) and `TITLE_COLOR`.
5. **Build the module.** Create `src/modules/newModule/index.js` exporting a `render()` function. Reuse what already exists:
   - `createDropzone()` for uploads
   - `createProgressBar()` for long operations
   - `downloadBlob()` / `getItem()` + `setItem()` (add a new key to `STORAGE_KEYS` in `storage.js` first) for persistence
   - The `_cleanup()` convention on your returned root element, so the router can revoke object URLs when someone navigates away
6. **Pick your heavy library and lazy-load it.** Follow the same pattern already used for FFmpeg.wasm in `audioWorkspace.js`: dynamic-import it, cache the loading promise at module scope, wire its progress reporting (if any) to a `ProgressBar`.
7. **Reference your new module's colors the same way existing ones do** — literal Tailwind classes wherever possible (`bg-newModule-DEFAULT`), `--accent` CSS variables only for genuinely per-instance runtime values.

Nothing about routing, theming, storage, or progress reporting is special-cased per module — a fourth module is exactly as much work as gluing a new feature into the existing scaffolding, not rebuilding the scaffolding.

## Tech stack

Vite · TailwindCSS · Cropper.js · FFmpeg.wasm · WaveSurfer.js (+ Regions, Timeline, Zoom plugins) · PDF-lib · pdf.js · JSZip