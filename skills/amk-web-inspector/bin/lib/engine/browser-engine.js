'use strict';

/**
 * web-inspector — BrowserEngine
 *
 * Owns a headless Chromium and the loading of the bundled Playwright runtime,
 * so callers never touch require('playwright') or chromium.launch(). It serves
 * three roles behind one consumer interface (newSession / close):
 *
 *   launch()        — local in-process browser (fallback path, color-picker).
 *   connectTo(ws)   — attach to a browser owned by the daemon (no ownership).
 *   startServer()   — the daemon side: launchServer() + a live wsEndpoint.
 *
 * close() only tears down what this instance owns: a launched browser is
 * closed; a connected one is merely disconnected (the daemon keeps it alive).
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { RuntimeMissingError } = require('../cli/exit-codes');
const { diagnoseChromiumLaunchFailure } = require('./runtime-diagnostics');

// bin/lib/engine/ -> skill root is three levels up.
const SKILL_DIR = path.resolve(__dirname, '..', '..', '..');
const INIT_SCRIPT = path.join(SKILL_DIR, 'bin', 'init.js');

class BrowserEngine {
  // Daemon lifecycle timing (shared by EngineServer and EngineClient).
  static IDLE_TIMEOUT_MS = 5 * 60 * 1000; // daemon self-stop after no touch
  static CONNECT_TIMEOUT_MS = 3000;       // chromium.connect attempt
  static STARTUP_TIMEOUT_MS = 8000;       // wait for the daemon to bind
  static LOCK_STALE_MS = 10000;           // abandoned startup lock reclaimed after

  #browser = null;
  #owned = false; // true => we launched it and must close it; false => connected

  static get skillDir() {
    return SKILL_DIR;
  }

  /**
   * Hash identifying the code running INSIDE the daemon, so a client can detect
   * a stale daemon after an edit. Covers only the daemon-side files + the
   * Playwright version — edits to capture tools do NOT invalidate a daemon.
   */
  static version() {
    if (BrowserEngine.#versionCache) return BrowserEngine.#versionCache;
    const files = [
      path.join(__dirname, 'browser-engine.js'),
      path.join(__dirname, 'engine-server.js'),
      path.join(SKILL_DIR, 'bin', 'web-inspector-engine.js'),
    ];
    const h = crypto.createHash('sha256');
    for (const f of files) {
      try { h.update(fs.readFileSync(f)); } catch { h.update(`missing:${f}`); }
    }
    try {
      const pkg = require(path.join(SKILL_DIR, 'node_modules', 'playwright', 'package.json'));
      h.update(`playwright@${pkg.version}`);
    } catch { h.update('playwright@unknown'); }
    BrowserEngine.#versionCache = h.digest('hex').slice(0, 16);
    return BrowserEngine.#versionCache;
  }

  static #versionCache = null;

  /**
   * Load a bundled runtime module from the skill's own node_modules, throwing a
   * RuntimeMissingError carrying the exact stderr text + exit code 2 when absent.
   * @param {'playwright'|'cheerio'|'js-beautify'|'turndown'} name
   */
  static loadModule(name) {
    try {
      return require(path.join(SKILL_DIR, 'node_modules', name));
    } catch {
      throw new RuntimeMissingError(...BrowserEngine.#missingModuleMessage(name));
    }
  }

  static #missingModuleMessage(name) {
    if (name === 'playwright') {
      return [
        'Web Inspector runtime is not installed.',
        [
          '',
          'Web Inspector runtime is not installed.',
          '',
          'After approval, initialize the bundled runtime:',
          '',
          `  node "${INIT_SCRIPT}" --install`,
          '',
        ].join('\n'),
      ];
    }
    return [
      `Web Inspector runtime is incomplete: ${name} is missing.`,
      [
        '',
        `Web Inspector runtime is incomplete: ${name} is missing.`,
        `After approval, run: node "${INIT_SCRIPT}" --force`,
        '',
      ].join('\n'),
    ];
  }

  /** Launch a local Chromium. Idempotent; we own and must close it. */
  async launch(options = {}) {
    if (this.#browser) return this.#browser;
    const { chromium } = BrowserEngine.loadModule('playwright');
    try {
      this.#browser = await chromium.launch(options);
      this.#owned = true;
    } catch (err) {
      const diagnostic = diagnoseChromiumLaunchFailure(err, {
        chromium,
        skillDir: SKILL_DIR,
        initScript: INIT_SCRIPT,
      });
      throw new RuntimeMissingError(diagnostic.message, diagnostic.stderr);
    }
    return this.#browser;
  }

  /**
   * Attach to a browser served by the daemon. We do NOT own it: close() only
   * drops our connection, leaving the daemon's Chromium alive.
   * @param {string} wsEndpoint
   * @param {{ timeout?: number }} [opts]
   */
  async connectTo(wsEndpoint, opts = {}) {
    const { chromium } = BrowserEngine.loadModule('playwright');
    this.#browser = await chromium.connect(wsEndpoint, { timeout: opts.timeout });
    this.#owned = false;
    return this.#browser;
  }

  get browser() {
    return this.#browser;
  }

  /** Open a ready-to-read page session on this engine's browser. */
  newSession(opts) {
    const { PageSession } = require('./page-session');
    return new PageSession(this.#browser, opts);
  }

  /** Tear down only what we own: close a launched browser, disconnect a connected one. */
  async close() {
    if (!this.#browser) return;
    if (this.#owned) await this.#browser.close();
    else await this.#browser.close(); // for a connected browser this is a disconnect
    this.#browser = null;
  }
}

module.exports = { BrowserEngine };
