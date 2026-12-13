'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');
const { isolatedSkill } = require('./isolated-skill');
const path = require('node:path');
const test = require('node:test');

function fixture(t) {
  const root = isolatedSkill(t);
  const { CachePaths } = require(path.join(root, 'bin/lib/config/paths'));
  const { SessionStore } = require(path.join(root, 'bin/lib/auth/session-store'));
  return { root, paths: CachePaths, SessionStore, state: path.join(root, '.skill-state'), legacy: path.join(root, '.web-inspector-cache') };
}

test('session previews leave legacy logins untouched until initialization', (t) => {
  const { root, paths, SessionStore, state, legacy } = fixture(t);
  const old = path.join(legacy, 'sessions');
  fs.mkdirSync(old, { recursive: true });
  fs.writeFileSync(path.join(old, 'index.json'), JSON.stringify({ 'site.test': { file: 'site.json' } }));
  fs.writeFileSync(path.join(old, 'site.json'), '{}');
  fs.writeFileSync(path.join(legacy, 'runtime-ready'), 'stamp');
  fs.writeFileSync(path.join(legacy, 'engine.log'), 'log');

  const cli = path.join(root, 'bin/web-inspector.js');
  const mode = fs.statSync(old).mode;
  for (const args of [['session-list'], ['session-clear', '--all', '--dry-run']]) {
    const result = JSON.parse(execFileSync(process.execPath, [cli, ...args]));
    assert.equal(result.count, 1);
    assert.equal(fs.statSync(old).mode, mode);
    assert.equal(fs.existsSync(state), false);
  }
  paths.ensureState();
  const store = new SessionStore();
  const file = path.join(state, 'data', 'sessions', 'site.json');
  assert.equal(store.resolve('https://site.test/page'), file);
  assert.equal(fs.readFileSync(file, 'utf8'), '{}');
  assert.equal(fs.existsSync(legacy), false);
  paths.ensureState();
  assert.deepEqual(fs.readdirSync(state).sort(), ['cache', 'config', 'data']);
  assert.equal(fs.readFileSync(path.join(state, 'cache', 'runtime-ready'), 'utf8'), 'stamp');
  assert.equal(fs.readFileSync(path.join(state, 'cache', 'engine.log'), 'utf8'), 'log');
  if (process.platform !== 'win32') {
    for (const name of ['', ...fs.readdirSync(state, { recursive: true })]) {
      const entry = fs.statSync(path.join(state, name));
      assert.equal(entry.mode & 0o777, entry.isDirectory() ? 0o700 : 0o600);
    }
  }
  fs.rmSync(paths.cacheDir, { recursive: true });
  paths.ensureState();
  assert.equal(new SessionStore().resolve('https://site.test'), file);
});

test('migration refuses conflicting session directories', (t) => {
  const { paths, SessionStore, state, legacy } = fixture(t);
  const store = new SessionStore();
  assert.deepEqual(store.list(), []);
  assert.equal(fs.existsSync(state), false);
  paths.ensureSessionsDir();
  const slot = store.reserve('https://site.test');
  assert.equal(path.dirname(slot.filePath), path.join(state, 'data', 'sessions'));
  fs.writeFileSync(slot.filePath, 'current');
  const old = path.join(legacy, 'sessions', slot.file);
  fs.mkdirSync(path.dirname(old), { recursive: true });
  fs.writeFileSync(old, 'legacy');
  assert.throws(() => paths.ensureState(), /Both session directories exist/);
  assert.equal(fs.readFileSync(slot.filePath, 'utf8'), 'current');
  assert.equal(fs.readFileSync(old, 'utf8'), 'legacy');
});

test('migration leaves unrelated files and legacy daemon state alone', (t) => {
  const { paths, legacy } = fixture(t);
  fs.mkdirSync(path.join(legacy, 'engine.lock'), { recursive: true });
  for (const name of ['keep', 'engine.json', 'runtime-ready']) fs.writeFileSync(path.join(legacy, name), name);
  paths.ensureState();
  paths.ensureState();
  assert.equal(fs.readFileSync(path.join(paths.cacheDir, 'runtime-ready'), 'utf8'), 'runtime-ready');
  assert.deepEqual(fs.readdirSync(legacy).sort(), ['engine.json', 'engine.lock', 'keep']);
});

test('first login saves private browser state without prior setup', async (t) => {
  const { root, paths, SessionStore } = fixture(t);
  const { LoginCommand } = require(path.join(root, 'bin/lib/commands/login-command'));
  const { BrowserEngine } = require(path.join(root, 'bin/lib/engine/browser-engine'));
  const { SessionValidator } = require(path.join(root, 'bin/lib/auth/session-validator'));
  const url = 'https://site.test/account';
  const state = { cookies: [], origins: [] };
  let save;
  const context = {
    exposeBinding(name, callback) { save = callback; },
    addInitScript() {},
    storageState: async () => state,
    newPage: async () => ({
      on() {},
      url: () => url,
      async goto() { await save({ page: this }); },
    }),
  };
  t.mock.method(LoginCommand, 'requireDisplay', () => {});
  t.mock.method(SessionValidator, 'check', async () => ({ valid: true }));
  t.mock.method(BrowserEngine.prototype, 'launch', async () => ({ newContext: async () => context }));
  await new LoginCommand().execute({ url });
  const file = new SessionStore().resolve(url);
  assert.deepEqual(JSON.parse(fs.readFileSync(file)), state);
  const names = fs.readdirSync(paths.sessionsDir);
  assert.deepEqual(names.sort(), ['index.json', path.basename(file)].sort());
  if (process.platform !== 'win32') {
    assert.equal(fs.statSync(paths.sessionsDir).mode & 0o777, 0o700);
    for (const name of names) assert.equal(fs.statSync(path.join(paths.sessionsDir, name)).mode & 0o777, 0o600);
  }
});

test('browser setup reports missing packages without downloading them', (t) => {
  const { root, state } = fixture(t);
  const modules = path.join(root, 'node_modules');
  if (fs.lstatSync(modules, { throwIfNoEntry: false })?.isSymbolicLink()) fs.unlinkSync(modules);
  fs.writeFileSync(path.join(root, 'package-lock.json'), '{}');
  const output = execFileSync(process.execPath, [path.join(root, 'bin/init.js')], { cwd: root });
  assert.deepEqual(JSON.parse(output), { status: 'setup-required' });
  assert.equal(fs.existsSync(path.join(state, 'cache/runtime-ready')), false);
});
