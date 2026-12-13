'use strict';

const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const CLI = path.resolve(__dirname, '..', 'bin', 'mocker.js');

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'skill_amk-mocker_'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const source = path.join(root, 'capture');
  fs.mkdirSync(path.join(source, 'css'), { recursive: true });
  fs.writeFileSync(path.join(source, 'page1.html'), '<!doctype html><title>Captured</title>');
  fs.writeFileSync(path.join(source, 'page1.png'), 'png');
  fs.writeFileSync(path.join(source, 'css', 'site.css'), 'body{}');
  const url = 'http://site.test/';
  const manifest = {
    command: 'capture-html',
    pages: [{ url, html: path.join(source, 'page1.html'), screenshot: path.join(source, 'page1.png') }],
  };
  const destination = path.join(root, 'mock');
  function run(target = destination, page = { url, description: 'Home' }, capture = manifest) {
    const specPath = path.join(root, 'spec.json');
    fs.writeFileSync(specPath, JSON.stringify({
      operation: 'new',
      destination: target,
      descriptor: { pages: [page] },
      capture: { enabled: true, source_dir: source, manifest: capture },
    }));
    return spawnSync(process.execPath, [CLI, 'create-project', '--spec', specPath], { encoding: 'utf8' });
  }
  return { root, source, destination, manifest, url, run };
}

test('imports a validated Web Inspector capture into master', (t) => {
  const { destination, run } = fixture(t);
  const result = run();
  assert.equal(result.status, 0, result.stderr);
  const output = JSON.parse(result.stdout);
  assert.deepEqual(output.captured, [
    path.join(destination, 'master', 'page1.html'),
    path.join(destination, 'master', 'page1.png'),
  ]);
  assert.equal(fs.readFileSync(path.join(destination, 'master', 'page1.html'), 'utf8'), '<!doctype html><title>Captured</title>');
  assert.equal(fs.readFileSync(path.join(destination, 'master', 'css', 'site.css'), 'utf8'), 'body{}');
});

test('mockups in one root keep separate page URLs and login requirements', (t) => {
  const captured = fixture(t);
  const mockupsRoot = path.join(captured.root, 'Design drafts');
  const projects = [
    ['20261213-1200_home', { url: captured.url, description: 'Home', auth: false }],
    ['20261213-1201_account', { url: 'https://account.test/', description: 'Account', auth: true }],
  ];
  for (const [folder, page] of projects) {
    const manifest = { ...captured.manifest, pages: [{ ...captured.manifest.pages[0], url: page.url }] };
    const result = captured.run(path.join(mockupsRoot, folder), page, manifest);
    assert.equal(result.status, 0, result.stderr);
  }
  assert.deepEqual(fs.readdirSync(mockupsRoot).sort(), projects.map(([folder]) => folder));
  for (const [folder, page] of projects) {
    const descriptor = path.join(mockupsRoot, folder, 'descriptor.json');
    assert.deepEqual(JSON.parse(fs.readFileSync(descriptor, 'utf8')).pages, [page]);
  }
});

test('rejects an out-of-order capture manifest before creating destination', (t) => {
  const { destination, run, manifest } = fixture(t);
  manifest.pages[0].url = 'http://site.test/other';
  const result = run();
  assert.equal(result.status, 1);
  assert.match(result.stderr, /URL does not match descriptor/);
  assert.equal(fs.existsSync(destination), false);
});

test('rejects an incomplete capture before creating destination', (t) => {
  const { destination, run, source } = fixture(t);
  fs.rmSync(path.join(source, 'page1.png'));
  const result = run();
  assert.equal(result.status, 1);
  assert.match(result.stderr, /missing screenshot artifact/);
  assert.equal(fs.existsSync(destination), false);
});
