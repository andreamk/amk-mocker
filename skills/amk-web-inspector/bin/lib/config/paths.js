'use strict';

const fs = require('node:fs');
const path = require('node:path');

const SKILL_DIR = path.resolve(__dirname, '..', '..', '..');
const STATE_DIR = path.join(SKILL_DIR, '.skill-state');
const CACHE_DIR = path.join(STATE_DIR, 'cache');
const SESSIONS_DIR = path.join(STATE_DIR, 'data', 'sessions');
const LEGACY_DIR = path.join(SKILL_DIR, '.web-inspector-cache');

function stat(file) {
  return fs.lstatSync(file, { throwIfNoEntry: false });
}

function privateDir(dir) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (!fs.lstatSync(dir).isDirectory()) throw new Error(`Expected a private directory: ${dir}`);
  fs.chmodSync(dir, 0o700);
}

function privateFile(file) {
  if (!fs.lstatSync(file).isFile()) throw new Error(`Expected a regular file: ${file}`);
  fs.chmodSync(file, 0o600);
}

function migrateLegacyState() {
  if (!stat(LEGACY_DIR)?.isDirectory()) return;
  const sessions = path.join(LEGACY_DIR, 'sessions');
  if (stat(sessions)) {
    if (stat(SESSIONS_DIR)) throw new Error('Both session directories exist. Resolve the conflict before migrating.');
    privateDir(sessions);
    for (const name of fs.readdirSync(sessions)) privateFile(path.join(sessions, name));
    // Keep the index and its session files together in one atomic move.
    fs.renameSync(sessions, SESSIONS_DIR);
  }

  // Leave live daemon descriptors, locks and unrelated files alone.
  for (const name of ['runtime-ready', 'engine.log']) {
    const source = path.join(LEGACY_DIR, name);
    const target = path.join(CACHE_DIR, name);
    if (stat(source)?.isFile() && !stat(target)) {
      privateFile(source);
      fs.renameSync(source, target);
    }
  }
  if (fs.readdirSync(LEGACY_DIR).length === 0) fs.rmdirSync(LEGACY_DIR);
}

const CachePaths = {
  cacheDir: CACHE_DIR,
  engineJson: path.join(CACHE_DIR, 'engine.json'),
  engineLock: path.join(CACHE_DIR, 'engine.lock'),
  engineLog: path.join(CACHE_DIR, 'engine.log'),

  ensureState() {
    for (const name of ['', 'config', 'data', 'cache']) privateDir(path.join(STATE_DIR, name));
    migrateLegacyState();
    const stamp = path.join(CACHE_DIR, 'runtime-ready');
    if (stat(stamp)) privateFile(stamp);
  },

  ensureSessionsDir() {
    this.ensureState();
    privateDir(SESSIONS_DIR);
  },

  get sessionsDir() {
    // Listing and previewing sessions must not change either layout.
    const legacy = path.join(LEGACY_DIR, 'sessions');
    if (stat(LEGACY_DIR)?.isDirectory() && stat(legacy)) {
      if (!stat(legacy).isDirectory()) throw new Error('Expected a private sessions directory.');
      if (stat(SESSIONS_DIR)) throw new Error('Both session directories exist. Resolve the conflict before migrating.');
      return legacy;
    }
    for (const dir of [STATE_DIR, path.join(STATE_DIR, 'data'), SESSIONS_DIR]) {
      const entry = stat(dir);
      if (entry && !entry.isDirectory()) throw new Error(`Expected a private directory: ${dir}`);
    }
    return SESSIONS_DIR;
  },
};

module.exports = { CachePaths };
