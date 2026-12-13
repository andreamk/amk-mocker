'use strict';

/**
 * web-inspector — ScreenshotCapture
 *
 * Captures a full-page PNG, or — with a selector — a PNG clipped to the first
 * matching node plus a fixed padding. Operates on a ready-to-read Page (see
 * PageSession) and returns the written dimensions. Selector-not-found /
 * no-bounding-box throw CaptureError (exit 3).
 */

const { CaptureError } = require('../cli/exit-codes');

const SELECTOR_PADDING = 30;
const SELECTOR_TIMEOUT_MS = 5000;

class ScreenshotCapture {
  #out;
  #selector;

  /** @param {{ out: string, selector?: string|null }} opts */
  constructor(opts) {
    this.#out = opts.out;
    this.#selector = opts.selector || null;
  }

  /**
   * @param {import('playwright').Page} page ready-to-read page
   * @returns {Promise<{ width: number, height: number, outAbs: string }>}
   */
  async run(page) {
    return this.#selector ? this.#captureSelector(page) : this.#captureFull(page);
  }

  async #captureFull(page) {
    await page.screenshot({ path: this.#out });
    const { width, height } = page.viewportSize();
    return { width, height, outAbs: this.#out };
  }

  async #captureSelector(page) {
    const locator = page.locator(this.#selector).first();
    try {
      await locator.waitFor({ state: 'visible', timeout: SELECTOR_TIMEOUT_MS });
    } catch {
      throw new CaptureError(
        `Selector not found or not visible within ${SELECTOR_TIMEOUT_MS}ms: ${this.#selector}`
      );
    }
    const bbox = await locator.boundingBox();
    if (!bbox) {
      throw new CaptureError(
        `Selector has no bounding box (likely zero-sized or detached): ${this.#selector}`
      );
    }
    const clip = this.#clip(bbox, page.viewportSize());
    await page.screenshot({ path: this.#out, clip });
    return { width: Math.round(clip.width), height: Math.round(clip.height), outAbs: this.#out };
  }

  /**
   * The element's bounding box expanded by SELECTOR_PADDING on every side,
   * clamped to the viewport so we never request pixels outside the document.
   */
  #clip(bbox, viewport) {
    const x = Math.max(0, bbox.x - SELECTOR_PADDING);
    const y = Math.max(0, bbox.y - SELECTOR_PADDING);
    const width = Math.min(viewport.width - x, bbox.width + SELECTOR_PADDING * 2);
    const height = Math.min(viewport.height - y, bbox.height + SELECTOR_PADDING * 2);
    return { x, y, width, height };
  }
}

module.exports = { ScreenshotCapture };
