'use strict';

/**
 * web-inspector — EngineClient
 *
 * The capture commands' source of a ready browser. It hides whether the
 * browser comes from the persistent daemon or from a local in-process launch:
 * connect() attaches to a live daemon (starting one if needed), and on any
 * failure it degrades to a local BrowserEngine so the skill never breaks.
 *
 * Consumer interface mirrors BrowserEngine (newSession / close) so a command
 * only swaps `new BrowserEngine()` for `new EngineClient()`.
 *
 * Set WEB_INSPECTOR_ENGINE_REQUIRED=1 to make a daemon failure fatal instead of
 * silently falling back (used by tests to prove the daemon really works).
 */

const fs = require('node:fs');
const { spawn } = require('node:child_process');
const http = require('node:http');
const path = require('node:path');

const { BrowserEngine } = require('./browser-engine');
const { CachePaths } = require('../config/paths');

class EngineClient {
  #engine = null;
  #usedDaemon = false;

  /** True once connected to (or having started) the daemon. */
  get usedDaemon() {
    return this.#usedDaemon;
  }

  /** Connect to the daemon (starting it if needed), or fall back to local. */
  async connect() {
    const required = process.env.WEB_INSPECTOR_ENGINE_REQUIRED === '1';
    try {
      this.#engine = await this.#connectOrStartDaemon();
      this.#usedDaemon = true;
      return this.#engine;
    } catch (err) {
      if (required) {
        throw new Error(`Daemon required but unavailable: ${err.message}`);
      }
      // Degrade to a local browser; note it where it won't pollute stdout.
      this.#logFallback(err);
      this.#engine = new BrowserEngine();
      await this.#engine.launch();
      this.#usedDaemon = false;
      return this.#engine;
    }
  }

  /** Open a ready-to-read page session. */
  newSession(opts) {
    return this.#engine.newSession(opts);
  }

  /** Release: disconnect from the daemon, or close the local browser. */
  async close() {
    if (this.#engine) await this.#engine.close();
    this.#engine = null;
  }

  /**
   * Stop the running daemon now, instead of waiting for its idle timeout: read
   * its descriptor, hit /shutdown, and wait for the pid to disappear. Returns
   * false if no daemon was running. Best-effort beyond the HTTP call.
   */
  async shutdownDaemon() {
    const desc = this.#readEngineJson();
    if (!desc || !desc.pid) return false;
    try { process.kill(desc.pid, 0); } catch { return false; } // already gone
    if (desc.touchUrl) await this.#requestShutdown(desc.touchUrl);
    return this.#waitForExit(desc.pid, BrowserEngine.CONNECT_TIMEOUT_MS);
  }

  #requestShutdown(touchUrl) {
    return new Promise((resolve) => {
      const req = http.get(`${touchUrl}/shutdown`, (res) => { res.resume(); res.on('end', resolve); });
      req.on('error', () => resolve());
      req.setTimeout(BrowserEngine.CONNECT_TIMEOUT_MS, () => { req.destroy(); resolve(); });
    });
  }

  /** Poll until the pid is gone or the deadline passes. */
  #waitForExit(pid, timeoutMs) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      try { process.kill(pid, 0); } catch { return true; } // gone
      EngineClient.#pause(50);
    }
    try { process.kill(pid, 0); return false; } catch { return true; }
  }

  static #pause(ms) {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
  }

  // --- daemon path ----------------------------------------------------------

  async #connectOrStartDaemon() {
    const desc = this.#readEngineJson();
    if (desc && this.#isUsable(desc)) {
      const engine = await this.#tryConnect(desc.wsEndpoint, desc.touchUrl);
      if (engine) return engine;
    }
    // No usable daemon. If a stale descriptor pointed at a now-dead daemon, its
    // Chromium child may be orphaned — reap it by its recorded pid before
    // starting a fresh one.
    if (desc) this.#reapOrphan(desc);
    this.#startDaemon();
    const fresh = this.#readEngineJson();
    if (!fresh) throw new Error('engine.json not written after start');
    const engine = await this.#tryConnect(fresh.wsEndpoint, fresh.touchUrl);
    if (!engine) throw new Error('connect failed after start');
    return engine;
  }

  #readEngineJson() {
    try {
      return JSON.parse(fs.readFileSync(CachePaths.engineJson, 'utf8'));
    } catch {
      return null;
    }
  }

  /** A daemon is usable if its pid is alive and its version matches our code. */
  #isUsable(desc) {
    if (!desc.pid || !desc.wsEndpoint) return false;
    if (desc.version !== BrowserEngine.version()) return false;
    try {
      process.kill(desc.pid, 0); // throws if the process is gone
      return true;
    } catch {
      return false;
    }
  }

  async #tryConnect(wsEndpoint, touchUrl) {
    const engine = new BrowserEngine();
    try {
      await engine.connectTo(wsEndpoint, { timeout: BrowserEngine.CONNECT_TIMEOUT_MS });
    } catch {
      return null;
    }
    if (touchUrl) this.#touch(touchUrl);
    return engine;
  }

  /** Reset the daemon idle timer (best-effort, fire-and-forget). */
  #touch(touchUrl) {
    try {
      const req = http.get(`${touchUrl}/touch`, (res) => res.resume());
      req.on('error', () => {});
      req.setTimeout(500, () => req.destroy());
    } catch {}
  }

  /**
   * Reap a Chromium orphaned by a dead daemon, using the browserPid the daemon
   * recorded in engine.json. Only fires when the daemon process itself is gone
   * (so we don't kill a browser still owned by a live daemon). Best-effort.
   */
  #reapOrphan(desc) {
    if (!desc.browserPid) return;
    // If the daemon is still alive, leave its browser alone.
    try { process.kill(desc.pid, 0); return; } catch { /* daemon is dead — proceed */ }
    try { process.kill(desc.browserPid); } catch { /* already gone */ }
  }

  /** Start the daemon under a mkdir lock, then wait for engine.json. */
  #startDaemon() {
    // The lock lives inside cacheDir, so cacheDir must exist before mkdir(lock)
    // — otherwise mkdir fails with ENOENT and we'd misread it as "lost the race".
    CachePaths.ensureState();

    const lock = CachePaths.engineLock;
    let holdsLock = false;
    try {
      fs.mkdirSync(lock, { mode: 0o700 }); // atomic: only EEXIST means another process won
      holdsLock = true;
    } catch (err) {
      if (err.code === 'EEXIST' && this.#lockIsStale(lock)) {
        try { fs.rmSync(lock, { recursive: true, force: true }); fs.mkdirSync(lock, { mode: 0o700 }); holdsLock = true; } catch {}
      }
    }

    if (holdsLock) {
      try {
        this.#launchDaemon();
      } finally {
        try { fs.rmSync(lock, { recursive: true, force: true }); } catch {}
      }
    } else {
      // Lost the race: poll briefly for the winner to publish engine.json.
      const deadline = Date.now() + BrowserEngine.LOCK_STALE_MS;
      while (Date.now() < deadline) {
        if (this.#readEngineJson()) return;
        EngineClient.#pause(50);
      }
    }
  }

  #launchDaemon() {
    CachePaths.ensureState();
    const engineScript = path.join(BrowserEngine.skillDir, 'bin', 'web-inspector-engine.js');
    const logFd = fs.openSync(CachePaths.engineLog, 'w', 0o600);
    try { fs.chmodSync(CachePaths.engineLog, 0o600); } catch {}
    let child;
    try {
      child = spawn(process.execPath, [engineScript], {
        detached: true,
        stdio: ['ignore', logFd, logFd],
      });
      child.unref();
    } finally {
      fs.closeSync(logFd);
    }

    const deadline = Date.now() + BrowserEngine.STARTUP_TIMEOUT_MS;
    while (Date.now() < deadline) {
      const desc = this.#readEngineJson();
      if (desc && desc.pid === child.pid) return;
      try { process.kill(child.pid, 0); } catch {
        throw new Error(`engine process ${child.pid} exited before publishing engine.json`);
      }
      EngineClient.#pause(50);
    }
    try { process.kill(child.pid); } catch {}
    let detail = '';
    try { detail = fs.readFileSync(CachePaths.engineLog, 'utf8').trim(); } catch {}
    throw new Error(`timeout waiting for engine.json${detail ? `: ${detail}` : ''}`);
  }

  #lockIsStale(lock) {
    try {
      return Date.now() - fs.statSync(lock).mtimeMs > BrowserEngine.LOCK_STALE_MS;
    } catch {
      return false;
    }
  }

  #logFallback(err) {
    const line = `[web-inspector] daemon unavailable, running in-process: ${err.message}\n`;
    try {
      CachePaths.ensureState();
      fs.appendFileSync(CachePaths.engineLog, line, { mode: 0o600 });
    } catch {}
    // Keep stderr clean by default (the capture still succeeds); surface the
    // fallback only when debugging is requested.
    if (process.env.WEB_INSPECTOR_DEBUG === '1') process.stderr.write(line);
  }
}

module.exports = { EngineClient };
