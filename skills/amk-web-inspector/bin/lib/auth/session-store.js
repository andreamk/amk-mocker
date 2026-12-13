'use strict';

/**
 * web-inspector — SessionStore
 *
 * The map of active login sessions and the rule that binds a URL to one.
 *
 * A session covers a URL PREFIX: logging in at http://myset.loc/wp-admin/
 * means every URL under myset.loc/wp-admin (…/users, …/options.php, …) reuses
 * that session, while myset.loc/blog does not. The prefix is host+port+path,
 * scheme-independent.
 *
 * State lives in .skill-state/data/sessions/: one storageState file per session
 * plus index.json mapping prefix -> file. The index is the single source of
 * truth for "what is logged in", so matching never parses file names.
 */

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const { CachePaths } = require('../config/paths');

class SessionStore {
  #sessionsDir;

  /** @param {{ sessionsDir?: string }} [opts] */
  constructor(opts = {}) {
    this.#sessionsDir = opts.sessionsDir || CachePaths.sessionsDir;
  }

  /**
   * Reduce a URL to its prefix: "host:port/path", no scheme, no trailing slash.
   * Scheme is dropped so http/https map to the same prefix. Throws on a bad URL.
   * This is the rule that binds a URL to a session; ProtectedAreas reuses it.
   */
  static prefixOf(url) {
    const u = new URL(url);
    const hostPort = u.host; // includes :port when non-default
    const p = u.pathname.replace(/\/+$/, ''); // drop trailing slash(es)
    return p ? `${hostPort}${p}` : hostPort;
  }

  /** True if `prefix` covers `target`: equal, or target continues at a "/". */
  static covers(prefix, target) {
    if (target === prefix) return true;
    return target.startsWith(prefix + '/');
  }

  /** A readable, collision-safe file name derived from the complete prefix. */
  static #fileFor(prefix) {
    const slug = prefix.replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 80) || 'session';
    const hash = crypto.createHash('sha256').update(prefix).digest('hex').slice(0, 12);
    return `${slug}.${hash}.json`;
  }

  get #indexPath() {
    return path.join(this.#sessionsDir, 'index.json');
  }

  #readIndex() {
    let text;
    try {
      text = fs.readFileSync(this.#indexPath, 'utf8');
    } catch (error) {
      if (error.code === 'ENOENT') return {};
      throw new Error(`Cannot read session index ${this.#indexPath}: ${error.message}`);
    }
    let parsed;
    try { parsed = JSON.parse(text); }
    catch (error) { throw new Error(`Session index is not valid JSON: ${error.message}`); }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Session index must contain a JSON object.');
    }
    for (const [prefix, entry] of Object.entries(parsed)) {
      if (!entry || typeof entry !== 'object' || typeof entry.file !== 'string' || !entry.file) {
        throw new Error(`Session index entry ${JSON.stringify(prefix)} is invalid.`);
      }
    }
    return parsed;
  }

  #writeIndex(index) {
    fs.mkdirSync(path.dirname(this.#indexPath), { recursive: true, mode: 0o700 });
    try { fs.chmodSync(path.dirname(this.#indexPath), 0o700); } catch {}
    const tempPath = `${this.#indexPath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tempPath, JSON.stringify(index, null, 2) + '\n', { mode: 0o600 });
    this.#replaceFile(tempPath, this.#indexPath);
  }

  /**
   * Reserve a session slot for `url`. Returns where to write the storageState
   * and the prefix it covers; the caller writes a temporary file, then calls
   * replaceCanonical().
   */
  reserve(url) {
    const prefix = SessionStore.prefixOf(url);
    const file = SessionStore.#fileFor(prefix);
    const filePath = path.join(this.#sessionsDir, file);
    return { prefix, file, filePath };
  }

  /**
   * Atomically replace the canonical session, then remove obsolete child
   * sessions that used to compete for the same protected area.
   */
  replaceCanonical(tempPath, prefix, file, savedAt) {
    fs.mkdirSync(this.#sessionsDir, { recursive: true, mode: 0o700 });
    try { fs.chmodSync(this.#sessionsDir, 0o700); } catch {}
    const fileName = path.basename(file);
    const filePath = path.join(this.#sessionsDir, fileName);
    try { fs.chmodSync(tempPath, 0o600); } catch {}
    this.#replaceFile(tempPath, filePath);
    try { fs.chmodSync(filePath, 0o600); } catch {}
    this.commitCanonical(prefix, fileName, savedAt);
    return filePath;
  }

  /** Record the canonical mapping and prune legacy descendant mappings. */
  commitCanonical(prefix, file, savedAt) {
    fs.mkdirSync(this.#sessionsDir, { recursive: true, mode: 0o700 });
    try { fs.chmodSync(this.#sessionsDir, 0o700); } catch {}
    try { fs.chmodSync(path.join(this.#sessionsDir, path.basename(file)), 0o600); } catch {}
    const index = this.#readIndex();
    const removedFiles = [];
    for (const candidate of Object.keys(index)) {
      if (candidate === prefix || !SessionStore.covers(prefix, candidate)) continue;
      removedFiles.push(index[candidate].file);
      delete index[candidate];
    }
    index[prefix] = { file: path.basename(file), savedAt };
    this.#writeIndex(index);
    this.#deleteUnreferenced(removedFiles, index);
  }

  /**
   * Longest-prefix match: the storageState path for the session covering `url`,
   * or null if none. "Covers" means the URL's prefix equals a registered prefix
   * or extends it at a path boundary (so /wp-admin matches /wp-admin/users but
   * not /wp-administrator).
   */
  resolveEntry(url) {
    let target;
    try { target = SessionStore.prefixOf(url); } catch { return null; }
    const index = this.#readIndex();

    let best = null;
    for (const prefix of Object.keys(index)) {
      if (!SessionStore.covers(prefix, target)) continue;
      if (!best || prefix.length > best.length) best = prefix;
    }
    if (!best) return null;

    const filePath = path.join(this.#sessionsDir, path.basename(index[best].file));
    return fs.existsSync(filePath) ? { prefix: best, filePath } : null;
  }

  resolve(url) {
    const entry = this.resolveEntry(url);
    return entry ? entry.filePath : null;
  }

  /** Resolve one canonical session without allowing a child prefix to shadow it. */
  resolvePrefix(prefix) {
    const index = this.#readIndex();
    if (!index[prefix] || typeof index[prefix].file !== 'string') return null;
    const filePath = path.join(this.#sessionsDir, path.basename(index[prefix].file));
    return fs.existsSync(filePath) ? filePath : null;
  }

  /** Delete exactly one invalid session without affecting independent child scopes. */
  invalidate(prefix) {
    const index = this.#readIndex();
    if (!index[prefix]) return false;
    const removedFile = index[prefix].file;
    delete index[prefix];
    this.#writeIndex(index);
    this.#deleteUnreferenced([removedFile], index);
    return true;
  }

  /** Delete a selected session tree, used by explicit scoped cleanup. */
  invalidatePrefix(prefix) {
    const index = this.#readIndex();
    const removedFiles = [];
    for (const candidate of Object.keys(index)) {
      if (candidate !== prefix && !SessionStore.covers(prefix, candidate)) continue;
      removedFiles.push(index[candidate].file);
      delete index[candidate];
    }
    if (removedFiles.length === 0) return false;
    this.#writeIndex(index);
    this.#deleteUnreferenced(removedFiles, index);
    return true;
  }

  #deleteUnreferenced(files, index) {
    const referenced = new Set(
      Object.values(index)
        .filter((entry) => entry && typeof entry.file === 'string')
        .map((entry) => path.basename(entry.file))
    );
    for (const file of files) {
      const fileName = path.basename(file || '');
      if (!fileName || referenced.has(fileName)) continue;
      try { fs.rmSync(path.join(this.#sessionsDir, fileName), { force: true }); } catch {}
    }
  }

  #replaceFile(source, target) {
    try {
      fs.renameSync(source, target);
      return;
    } catch (err) {
      if (!['EEXIST', 'EPERM'].includes(err.code) || !fs.existsSync(target)) throw err;
    }

    const backup = `${target}.${process.pid}.${Date.now()}.bak`;
    fs.renameSync(target, backup);
    try {
      fs.renameSync(source, target);
      fs.rmSync(backup, { force: true });
    } catch (err) {
      try {
        if (!fs.existsSync(target) && fs.existsSync(backup)) fs.renameSync(backup, target);
      } catch {}
      throw err;
    }
  }

  list() {
    const index = this.#readIndex();
    return Object.keys(index).sort().map((prefix) => ({ prefix, ...index[prefix] }));
  }

  #matchingPrefixes(index, scopeUrl) {
    const scope = scopeUrl ? SessionStore.prefixOf(scopeUrl) : null;
    return Object.keys(index).sort().filter(prefix => scope === null || SessionStore.covers(scope, prefix));
  }

  previewClear(scopeUrl = null) {
    return this.#matchingPrefixes(this.#readIndex(), scopeUrl);
  }

  clear(scopeUrl = null) {
    const index = this.#readIndex();
    const prefixes = this.#matchingPrefixes(index, scopeUrl);
    if (!prefixes.length) return [];
    const files = prefixes.map(prefix => index[prefix].file);
    for (const prefix of prefixes) delete index[prefix];
    this.#writeIndex(index);
    this.#deleteUnreferenced(files, index);
    return prefixes;
  }
}

module.exports = { SessionStore };
