import * as pdfjsLib from 'pdfjs-dist';
import workerSrc from 'pdfjs-dist/build/pdf.worker.mjs?url';

// Same `?url` trick used for FFmpeg's core: pdf.js does its actual page
// rendering inside a Web Worker, so it needs a real file to point that
// worker at, not something bundled inline. Self-hosting it this way (as
// opposed to a CDN) keeps the "your files never leave your device"
// promise honest — nothing here depends on a third party being reachable.
pdfjsLib.GlobalWorkerOptions.workerSrc = workerSrc;

/**
 * Browsers have no native way to turn a PDF page into an image — pdf.js
 * is what makes a visual thumbnail possible at all here, by actually
 * parsing the PDF and rasterizing a page onto a canvas.
 *
 * @param {File} file
 * @returns {Promise<{ pageCount: number, thumbnailCanvas: HTMLCanvasElement }>}
 */
export async function getPdfPreview(file) {
  const bytes = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: bytes }).promise;
  const page = await pdf.getPage(1);
  const viewport = page.getViewport({ scale: 0.3 });

  const canvas = document.createElement('canvas');
  canvas.width = viewport.width;
  canvas.height = viewport.height;
  await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;

  return { pageCount: pdf.numPages, thumbnailCanvas: canvas };
}

/**
 * Same idea as getPdfPreview, but renders every page — needed for a page
 * editor where you're picking individual pages to rotate, delete, or
 * split out, not just previewing a whole file in a list.
 *
 * @param {File} file
 * @param {number} [scale]
 * @returns {Promise<HTMLCanvasElement[]>}
 */
export async function getAllPageThumbnails(file, scale = 0.28) {
  const bytes = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: bytes }).promise;

  const thumbnails = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
    thumbnails.push(canvas);
  }
  return thumbnails;
}