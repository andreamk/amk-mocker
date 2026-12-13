'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { AuthGate } = require('../bin/lib/auth/auth-gate');
const { SessionStore } = require('../bin/lib/auth/session-store');
const { AuthRequiredError, CaptureError } = require('../bin/lib/cli/exit-codes');

const TARGET_URL = 'http://site.test/wp-admin/admin.php?page=plugin';
const AREA = {
  url: 'http://site.test/wp-admin/',
  label: 'Admin',
  prefix: 'site.test/wp-admin',
  authSelector: null,
};

function makeHarness(t, authSelector = null) {
  const sessionsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'web-inspector-auth-'));
  t.after(() => fs.rmSync(sessionsDir, { recursive: true, force: true }));
  const store = new SessionStore({ sessionsDir });
  const area = { ...AREA, authSelector };
  const areas = {
    protectingEntry: () => area,
  };
  const slot = store.reserve(area.url);
  fs.writeFileSync(slot.filePath, '{}');
  store.commitCanonical(slot.prefix, slot.file, '2026-01-01T00:00:00Z');
  return { store, slot, gate: new AuthGate({ store, areas }) };
}

test('protected pages reuse the longest-prefix session covering the target', async (t) => {
  const { store, gate } = makeHarness(t);
  const child = store.reserve('http://site.test/wp-admin/admin.php');
  fs.writeFileSync(child.filePath, '{"child":true}');
  store.commitCanonical(child.prefix, child.file, '2025-01-01T00:00:00Z');

  const context = await gate.resolve(TARGET_URL);

  assert.equal(context.storageState, child.filePath);
  assert.equal(context.sessionPrefix, child.prefix);
  await gate.validate({ url: () => TARGET_URL }, context);
  assert.equal(store.resolvePrefix(child.prefix), child.filePath);
});

test('a redirect outside the protected area invalidates the expired session', async (t) => {
  const { store, slot, gate } = makeHarness(t);
  const context = await gate.resolve(TARGET_URL);

  let authError;
  await assert.rejects(
    gate.validate({ url: () => 'http://site.test/wp-login.php' }, context),
    (err) => {
      authError = err;
      return err instanceof AuthRequiredError && err.targetUrl === TARGET_URL;
    }
  );
  assert.match(authError.stderr, /--url 'http:\/\/site\.test\/wp-admin\/admin\.php\?page=plugin'/);
  assert.match(authError.stderr, /--scope-url 'http:\/\/site\.test\/wp-admin\/'/);
  assert.equal(store.resolvePrefix(slot.prefix), null);
  assert.equal(fs.existsSync(slot.filePath), false);
});

test('invalidating a broad session preserves unrelated child scopes', async (t) => {
  const { store, slot, gate } = makeHarness(t);
  const child = store.reserve('http://site.test/wp-admin/other/');
  fs.writeFileSync(child.filePath, '{"other":true}');
  store.commitCanonical(child.prefix, child.file, '2026-01-01T00:00:00Z');
  const context = await gate.resolve(TARGET_URL);

  await assert.rejects(gate.validate({ url: () => 'http://site.test/wp-login.php' }, context), AuthRequiredError);
  assert.equal(store.resolvePrefix(slot.prefix), null);
  assert.equal(store.resolvePrefix(child.prefix), child.filePath);
});

test('an uncertain browser error preserves the cached session', async (t) => {
  const { store, slot, gate } = makeHarness(t, '#authenticated');
  const context = await gate.resolve(TARGET_URL);
  const page = {
    url: () => TARGET_URL,
    locator: () => ({ count: async () => { throw new Error('browser unavailable'); } }),
  };

  await assert.rejects(gate.validate(page, context), /browser unavailable/);
  assert.equal(store.resolvePrefix(slot.prefix), slot.filePath);
  assert.equal(fs.existsSync(slot.filePath), true);
});

test('a wrong internal redirect fails capture without deleting the session', async (t) => {
  const { store, slot, gate } = makeHarness(t);
  const context = await gate.resolve(TARGET_URL);

  await assert.rejects(
    gate.validate({ url: () => 'http://site.test/wp-admin/index.php' }, context),
    (err) => err instanceof CaptureError && /did not reach the requested page/.test(err.message)
  );
  assert.equal(store.resolvePrefix(slot.prefix), slot.filePath);
  assert.equal(fs.existsSync(slot.filePath), true);
});
