'use strict';

/**
 * web-inspector — EngineServer
 *
 * The daemon side of the persistent browser. Owns a long-lived Playwright
 * browserServer (chromium.launchServer) plus a tiny HTTP control channel:
 *
 *   GET /touch     — reset the idle timer (clients ping this on connect)
 *   GET /shutdown  — graceful stop (close browser, remove engine.json, exit 0)
 *
 * On start it writes engine.json ({ wsEndpoint, touchUrl, pid, version,
 * startedAt }) under .skill-state/cache/ and prints one JSON startup object
 * to stdout for diagnostics. It shuts itself down after
 * IDLE_TIMEOUT_MS without a touch.
 */

const http = require('node:http');
const fs = require('node:fs');

const { BrowserEngine } = require('./browser-engine');
const { CachePaths } = require('../config/paths');

class EngineServer {
  #server = null;
  #httpServer = null;
  #idleTimer = null;

  async start() {
    const { chromium } = BrowserEngine.loadModule('playwright');
    CachePaths.ensureState();
    this.#server = await chromium.launchServer();
    const wsEndpoint = this.#server.wsEndpoint();
    // The browser's own pid, recorded so a client can reap it directly if this
    // daemon ever dies without closing it (no argv marker / pkill needed).
    const proc = this.#server.process();
    const browserPid = proc ? proc.pid : null;

    const touchUrl = await this.#startControlChannel();

    fs.writeFileSync(CachePaths.engineJson, JSON.stringify({
      wsEndpoint,
      touchUrl,
      pid: process.pid,
      browserPid,
      version: BrowserEngine.version(),
      startedAt: new Date().toISOString(),
    }, null, 2) + '\n', { mode: 0o600 });
    try { fs.chmodSync(CachePaths.engineJson, 0o600); } catch {}

    this.#armIdleTimer();

    process.on('SIGTERM', () => this.stop(0));
    process.on('SIGINT', () => this.stop(0));

    // Structured startup output is useful for direct diagnostics; clients read engine.json.
    process.stdout.write(JSON.stringify({
      command: 'engine-start', wsEndpoint, touchUrl, pid: process.pid, browserPid,
    }) + '\n');
  }

  #startControlChannel() {
    return new Promise((resolve) => {
      this.#httpServer = http.createServer((req, res) => {
        if (req.url === '/touch') {
          this.#armIdleTimer();
          res.writeHead(200).end('ok');
        } else if (req.url === '/shutdown') {
          res.writeHead(200).end('bye');
          this.stop(0);
        } else {
          res.writeHead(404).end('not found');
        }
      });
      this.#httpServer.listen(0, '127.0.0.1', () => {
        resolve(`http://127.0.0.1:${this.#httpServer.address().port}`);
      });
    });
  }

  #armIdleTimer() {
    if (this.#idleTimer) clearTimeout(this.#idleTimer);
    this.#idleTimer = setTimeout(() => this.stop(0), BrowserEngine.IDLE_TIMEOUT_MS);
    this.#idleTimer.unref();
  }

  async stop(code) {
    if (this.#idleTimer) clearTimeout(this.#idleTimer);
    try { fs.rmSync(CachePaths.engineJson, { force: true }); } catch {}
    try { fs.rmSync(CachePaths.engineLock, { recursive: true, force: true }); } catch {}
    if (this.#httpServer) { try { this.#httpServer.close(); } catch {} }
    if (this.#server) { try { await this.#server.close(); } catch {} }
    process.exit(code);
  }
}

module.exports = { EngineServer };
