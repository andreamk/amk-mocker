'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { SessionStore } = require('../bin/lib/auth/session-store');

function makeStore(t) {
  const sessionsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'web-inspector-sessions-'));
  t.after(() => fs.rmSync(sessionsDir, { recursive: true, force: true }));
  return { store: new SessionStore({ sessionsDir }), sessionsDir };
}

function seed(store, url, content, savedAt = '2026-01-01T00:00:00Z') {
  const slot = store.reserve(url);
  fs.mkdirSync(path.dirname(slot.filePath), { recursive: true });
  fs.writeFileSync(slot.filePath, content);
  store.commitCanonical(slot.prefix, slot.file, savedAt);
  return slot;
}

test('reports a malformed session index instead of silently discarding it', (t) => {
  const { store, sessionsDir } = makeStore(t);
  fs.writeFileSync(path.join(sessionsDir, 'index.json'), '{bad');
  assert.throws(() => store.list(), /Session index is not valid JSON/);
});

test('canonical replacement removes competing descendant sessions', (t) => {
  const { store } = makeStore(t);
  const parent = seed(store, 'http://site.test/wp-admin/', 'old-parent');
  const child = seed(store, 'http://site.test/wp-admin/admin.php', 'old-child');

  const tempPath = `${parent.filePath}.tmp`;
  fs.writeFileSync(tempPath, 'new-parent');
  store.replaceCanonical(tempPath, parent.prefix, parent.file, '2026-02-01T00:00:00Z');

  assert.equal(fs.readFileSync(parent.filePath, 'utf8'), 'new-parent');
  assert.equal(store.resolvePrefix(parent.prefix), parent.filePath);
  assert.equal(store.resolvePrefix(child.prefix), null);
  assert.equal(fs.existsSync(child.filePath), false);
  assert.deepEqual(store.list().map((entry) => entry.prefix), [parent.prefix]);
  if (process.platform !== 'win32') {
    assert.equal(fs.statSync(path.dirname(parent.filePath)).mode & 0o777, 0o700);
    assert.equal(fs.statSync(parent.filePath).mode & 0o777, 0o600);
  }
});

test('invalidating a proven-expired session deletes its file and index entry', (t) => {
  const { store } = makeStore(t);
  const session = seed(store, 'http://site.test/wp-admin/', 'expired');
  const child = seed(store, 'http://site.test/wp-admin/admin.php', 'obsolete-child');

  assert.equal(store.invalidatePrefix(session.prefix), true);
  assert.equal(store.resolvePrefix(session.prefix), null);
  assert.equal(fs.existsSync(session.filePath), false);
  assert.equal(fs.existsSync(child.filePath), false);
  assert.deepEqual(store.list(), []);
});

test('preview and scoped clear affect only the selected session tree', (t) => {
  const { store } = makeStore(t);
  seed(store, 'http://site.test/wp-admin/', 'admin');
  seed(store, 'http://site.test/account/', 'account');
  seed(store, 'http://other.test/', 'other');

  assert.deepEqual(store.previewClear('http://site.test/wp-admin/'), ['site.test/wp-admin']);
  assert.deepEqual(store.clear('http://site.test/wp-admin/'), ['site.test/wp-admin']);
  assert.deepEqual(store.list().map((entry) => entry.prefix), ['other.test', 'site.test/account']);
  assert.deepEqual(store.clear(), ['other.test', 'site.test/account']);
  assert.deepEqual(store.list(), []);
});
