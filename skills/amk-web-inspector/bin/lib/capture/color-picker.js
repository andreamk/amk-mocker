'use strict';

/**
 * web-inspector — ColorPicker
 *
 * Samples exact pixel colors from a local image at given {x,y} coordinates,
 * using the bundled Chromium to decode the image and read pixels via Canvas.
 * It navigates no URL, so it skips PageSession and loads a blank page with a
 * sampling routine. Throws CaptureError on failure.
 */

const path = require('node:path');
const fs = require('node:fs');

const { CaptureError } = require('../cli/exit-codes');

class ColorPicker {
  #engine;

  /** @param {import('../engine/browser-engine').BrowserEngine} engine */
  constructor(engine) {
    this.#engine = engine;
  }

  static #mimeFromExt(p) {
    const ext = path.extname(p).toLowerCase();
    if (ext === '.png') return 'image/png';
    if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
    if (ext === '.webp') return 'image/webp';
    if (ext === '.gif') return 'image/gif';
    if (ext === '.bmp') return 'image/bmp';
    if (ext === '.avif') return 'image/avif';
    if (ext === '.svg') return 'image/svg+xml';
    return 'application/octet-stream';
  }

  static #toHex(rgb) {
    return '#' + rgb.map((n) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0')).join('');
  }

  /**
   * @param {{ image: string, points: Array<{x:number,y:number}> }} opts
   * @returns {Promise<{ image, width, height, results }>}
   */
  async run({ image, points }) {
    const absPath = path.resolve(image);
    if (!fs.existsSync(absPath)) throw new CaptureError(`Image not found: ${absPath}`);
    const buf = fs.readFileSync(absPath);
    const dataUrl = `data:${ColorPicker.#mimeFromExt(absPath)};base64,${buf.toString('base64')}`;

    const browser = await this.#engine.launch();
    const ctx = await browser.newContext({ viewport: { width: 1, height: 1 } });
    try {
      const page = await ctx.newPage();
      await page.setContent('<!doctype html><html><body></body></html>');
      const sampled = await page.evaluate(ColorPicker.sampleRoutine, { url: dataUrl, points })
        .catch((err) => { throw new CaptureError(`Could not decode image at ${absPath}: ${err.message}`); });
      const results = this.#formatResults(sampled.results);
      return { command: 'color-picker', image: absPath, width: sampled.width, height: sampled.height, results };
    } finally {
      await ctx.close();
    }
  }

  #formatResults(raw) {
    const results = [];
    for (const r of raw) {
      if (r.error === 'out_of_bounds') {
        throw new CaptureError(`Point (${r.x}, ${r.y}) is out of bounds for this image.`);
      }
      const rgb = [r.r, r.g, r.b];
      results.push({ x: r.x, y: r.y, hex: ColorPicker.#toHex(rgb), rgb, alpha: r.a });
    }
    return results;
  }

  /**
   * Runs INSIDE the page (serialized by Playwright — non-private static).
   * Decodes the image onto a canvas and samples one pixel at a time to keep
   * memory bounded for large images.
   */
  static async sampleRoutine({ url, points }) {
    const img = new Image();
    img.src = url;
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = () => reject(new Error('decode failed'));
    });
    const w = img.naturalWidth;
    const h = img.naturalHeight;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const c2d = canvas.getContext('2d');
    c2d.drawImage(img, 0, 0);
    const out = { width: w, height: h, results: [] };
    for (const p of points) {
      if (p.x < 0 || p.y < 0 || p.x >= w || p.y >= h) {
        out.results.push({ x: p.x, y: p.y, error: 'out_of_bounds' });
        continue;
      }
      const { data } = c2d.getImageData(p.x, p.y, 1, 1);
      out.results.push({ x: p.x, y: p.y, r: data[0], g: data[1], b: data[2], a: data[3] });
    }
    return out;
  }
}

module.exports = { ColorPicker };
