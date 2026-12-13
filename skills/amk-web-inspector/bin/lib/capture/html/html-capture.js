'use strict';

/**
 * web-inspector — HtmlCapture
 *
 * Orchestrates capturing one or more pages as a single structured standalone
 * archive: buffer the network responses during navigation (AssetCollection),
 * then persist assets, rewrite the captured CSS files, rewrite the hydrated
 * HTML (HtmlRewriter), and write `<pageName>.html`.
 *
 * One instance owns ONE shared AssetCollection. Capturing several pages through
 * the same instance collapses their shared assets by content (the dedup lives
 * in AssetCollection). Single-page flow: one attach()/navigate/finalize cycle
 * writing `page1.html`. Multi-page flow: repeat attach(page,url)/navigate/
 * finalize(name) for each page, reusing the same instance.
 *
 * Operates on a PageSession-prepared page: the caller attaches BEFORE
 * navigation, navigates, then calls finalize().
 */

const path = require('node:path');
const fs = require('node:fs');

const { AssetCollection } = require('./asset-collection');
const { HtmlRewriter } = require('./html-rewriter');

const VALID_SCOPES = new Set(['page-only', 'same-origin', 'full']);

class HtmlCapture {
  #out;
  #withJs;
  #scope;
  #cheerio;
  #beautify;
  #assets;
  #pending = new Set();
  #page = null;
  #url = null;

  /**
   * @param {{ out: string, withJs?: boolean, scope?: string }} opts
   * @param {{ cheerio: object, beautify: object }} deps
   */
  constructor(opts, deps) {
    this.#out = opts.out; // absolute output dir, prepared by the command
    this.#withJs = !!opts.withJs;
    this.#scope = opts.scope || 'page-only';
    this.#cheerio = deps.cheerio;
    this.#beautify = deps.beautify;
    this.#assets = new AssetCollection();
  }

  /**
   * Attach a response buffer to `page` BEFORE navigation, for the page that will
   * be navigated to `url`. Call once per page (each page of a multi-page capture
   * gets its own session/page); the shared AssetCollection persists across calls
   * so assets common to several pages are buffered once and deduped on persist.
   */
  attach(page, url) {
    this.#page = page;
    this.#url = url;

    const pageOrigin = new URL(url).origin;
    page.on('response', (response) => {
      const pending = this.#bufferResponse(response, page, pageOrigin);
      this.#pending.add(pending);
      pending.finally(() => this.#pending.delete(pending));
    });
  }

  async #bufferResponse(response, page, pageOrigin) {
    try {
      const requestUrl = response.url();
      if (requestUrl.startsWith('data:') || requestUrl.startsWith('blob:') || !response.ok()) return;
      if (this.#scope !== 'full') {
        if (this.#scope === 'page-only' && response.frame() !== page.mainFrame()) return;
        let responseOrigin;
        try { responseOrigin = new URL(requestUrl).origin; } catch { return; }
        if (responseOrigin !== pageOrigin) return;
      }
      const contentType = response.headers()['content-type'] || '';
      const category = AssetCollection.categorize(contentType, requestUrl);
      if (!category || (category === 'js' && !this.#withJs) || this.#assets.has(requestUrl)) return;
      this.#assets.add(requestUrl, category, await response.body(), contentType);
    } catch {
      // Individual assets are best-effort; navigation and document capture still continue.
    }
  }

  /**
   * Persist assets, rewrite CSS + HTML for the page just navigated, and write
   * the page's HTML file.
   * @param {string} [pageName] base name without extension (default 'page1').
   * @returns {Promise<string>} absolute path of the written HTML file.
   */
  async finalize(pageName = 'page1') {
    await Promise.all([...this.#pending]);
    const outAbs = this.#out;
    this.#assets.persist(outAbs);
    this.#assets.rewriteCssFiles(outAbs, this.#beautify);

    const html = await this.#page.content();
    const pageUrl = this.#page.url();
    const rewriter = new HtmlRewriter(html, pageUrl, this.#assets, this.#cheerio, {
      withJs: this.#withJs,
      scope: this.#scope,
    });
    const outFile = path.join(outAbs, `${pageName}.html`);
    fs.writeFileSync(outFile, rewriter.render());
    return outFile;
  }
}

module.exports = { HtmlCapture, VALID_SCOPES };
