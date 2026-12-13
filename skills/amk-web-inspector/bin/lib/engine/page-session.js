'use strict';

/**
 * web-inspector — PageSession
 *
 * Owns a browser context + page for a single capture and brings the page to
 * the shared "ready to read" state: navigate (load + bounded network idle) → preScroll → fit
 * viewport to document → settle. Single source of truth for what the page
 * looks like when we read it.
 *
 * Throws PageHttpError on HTTP >= 400 rather than exiting, so the capture
 * classes stay free of process/console side effects; the command translates it.
 */

const { PageHttpError } = require('../cli/exit-codes');
const { PageActions } = require('../capture/page-actions');

const DEFAULT_VIEWPORT = { width: 1440, height: 900 };
const WAIT_UNTIL = 'load';
// Pages with polling or open connections never go idle; read them anyway after this.
const NETWORK_IDLE_MS = 5000;
const SETTLE_MS = 500;
// Headless Chromium announces itself as "HeadlessChrome" and some sites block or
// alter pages for it; present the UA of a regular desktop Chrome instead.
const DESKTOP_USER_AGENT = (major) =>
  `Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${major}.0.0.0 Safari/537.36`;

class PageSession {
  #browser;
  #viewport;
  #storageState;
  #actions;
  #context = null;
  #page = null;
  #response = null;

  /**
   * @param {import('playwright').Browser} browser
   * @param {{ viewport?: {width:number,height:number},
   *           storageState?: string|object,
   *           actions?: Array<object> }} [opts]
   *   storageState: a saved login session (path to a sessions/<name>.json file,
   *   or the parsed object) — the page then loads authenticated.
   *   actions: validated page-preparation steps (see PageActions) run once the
   *   page is settled, before any capture reads it.
   */
  constructor(browser, opts = {}) {
    this.#browser = browser;
    this.#viewport = opts.viewport || DEFAULT_VIEWPORT;
    this.#storageState = opts.storageState || undefined;
    this.#actions = opts.actions && opts.actions.length ? opts.actions : null;
  }

  static get defaultViewport() {
    return DEFAULT_VIEWPORT;
  }

  /** Regular desktop Chrome UA matching the running browser's major version. */
  static userAgentFor(browserVersion) {
    const major = String(browserVersion || '').split('.')[0] || '0';
    return DESKTOP_USER_AGENT(major);
  }

  static shouldIgnoreHttpsErrors(url) {
    try {
      const parsed = new URL(url);
      return parsed.protocol === 'https:' && parsed.hostname.endsWith('.test');
    } catch {
      return false;
    }
  }

  get page() {
    return this.#page;
  }

  get response() {
    return this.#response;
  }

  get status() {
    return this.#response ? this.#response.status() : null;
  }

  /**
   * Create the context/page and bring `url` to the ready-to-read state.
   * @returns {Promise<import('playwright').Page>}
   */
  async open(url) {
    await this.prepare(url);
    return this.navigate(url);
  }

  /**
   * Create context/page WITHOUT navigating, for callers that must attach
   * listeners before goto (e.g. HtmlCapture buffering network responses).
   * @returns {Promise<import('playwright').Page>}
   */
  async prepare(url) {
    const opts = {
      viewport: this.#viewport,
      userAgent: PageSession.userAgentFor(this.#browser.version()),
    };
    if (this.#storageState) opts.storageState = this.#storageState;
    if (PageSession.shouldIgnoreHttpsErrors(url)) opts.ignoreHTTPSErrors = true;
    this.#context = await this.#browser.newContext(opts);
    this.#page = await this.#context.newPage();
    return this.#page;
  }

  /** Navigate + settle an already-prepared page. */
  async navigate(url) {
    const response = await this.#page.goto(url, { waitUntil: WAIT_UNTIL });
    this.#response = response;
    const status = response ? response.status() : null;
    if (status !== null && status >= 400) {
      throw new PageHttpError(status, url);
    }
    await this.#page.waitForLoadState('networkidle', { timeout: NETWORK_IDLE_MS }).catch((error) => {
      if (error.name !== 'TimeoutError') throw error;
    });
    await this.#preScroll();
    await this.#fitViewportToDocument();
    await this.#page.waitForTimeout(SETTLE_MS);
    if (this.#actions) {
      // Prepare the page (open toggles/menus/…) before any capture reads it.
      await new PageActions(this.#actions).run(this.#page);
      // Opening sections can change the document height — re-fit so a full-page
      // capture includes the newly revealed content instead of clipping it.
      await this.#fitViewportToDocument();
      await this.#page.waitForTimeout(SETTLE_MS);
    }
    return this.#page;
  }

  /**
   * Scroll top→bottom in steps to trigger lazy-loaded content and
   * scroll-revealed animations, then scroll back to top.
   */
  async #preScroll() {
    await this.#page.evaluate(async () => {
      const step = Math.max(200, Math.floor(window.innerHeight * 0.8));
      const pause = (ms) => new Promise((r) => setTimeout(r, ms));
      let y = 0;
      while (y < document.body.scrollHeight) {
        window.scrollTo(0, y);
        await pause(150);
        y += step;
      }
      window.scrollTo(0, document.body.scrollHeight);
      await pause(300);
      window.scrollTo(0, 0);
      await pause(200);
    });
  }

  /**
   * Resize the viewport to match the document height so the entire page fits in
   * a single frame, sidestepping fixed/sticky duplication of fullPage capture.
   */
  async #fitViewportToDocument() {
    const docHeight = await this.#page.evaluate(() => Math.max(
      document.body.scrollHeight,
      document.documentElement.scrollHeight,
      document.body.offsetHeight,
      document.documentElement.offsetHeight
    ));
    await this.#page.setViewportSize({ width: this.#viewport.width, height: docHeight });
  }

  async close() {
    if (this.#context) {
      await this.#context.close();
      this.#context = null;
      this.#page = null;
    }
  }
}

module.exports = { PageSession };
