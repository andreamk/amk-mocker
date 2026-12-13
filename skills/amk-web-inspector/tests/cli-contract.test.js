'use strict';

const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const test = require('node:test');

const { isolatedSkill } = require('./isolated-skill');
const root = isolatedSkill(test);
const CLI = path.join(root, 'bin', 'web-inspector.js');

function run(args) {
  const result = spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8' });
  assert.ifError(result.error);
  return result;
}

test('top-level help is discoverable', () => {
  const result = run(['--help']);
  assert.equal(result.status, 0);
  assert.match(result.stdout, /capture-html/);
  assert.match(result.stdout, /session-clear/);
  assert.equal(result.stderr, '');
});

test('successful session listing is JSON-only on stdout', () => {
  const result = run(['session-list']);
  assert.equal(result.status, 0, result.stderr);
  const output = JSON.parse(result.stdout);
  assert.equal(output.command, 'session-list');
  assert.equal(output.count, output.sessions.length);
  assert.equal(result.stderr, '');
});

test('session clear requires an explicit scope and supports read-only dry-run', () => {
  const missing = run(['session-clear', '--dry-run']);
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /Choose exactly one/);

  const preview = run(['session-clear', '--all', '--dry-run']);
  assert.equal(preview.status, 0, preview.stderr);
  const output = JSON.parse(preview.stdout);
  assert.equal(output.command, 'session-clear');
  assert.equal(output.dryRun, true);
  assert.equal(output.all, true);
});

test('capture commands reject missing flag values before browser startup', () => {
  const screenshot = run(['screenshot', '--url', 'http://site.test', '--out', 'x.png', '--selector']);
  assert.equal(screenshot.status, 1);
  assert.match(screenshot.stderr, /Missing value for --selector/);

  const dom = run(['dom-inspector', '--url', 'http://site.test', '--selector']);
  assert.equal(dom.status, 1);
  assert.match(dom.stderr, /Missing value for --selector/);

  const read = run(['read']);
  assert.equal(read.status, 1);
  assert.match(read.stderr, /Missing required argument: --url/);
});

test('URLs cannot embed credentials', () => {
  const result = run(['dom-inspector', '--url', 'http://user:secret@site.test/', '--selector', 'body']);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /credentials must not be embedded/);
});

test('protected pages without a session return the scoped login command', () => {
  const result = run([
    'dom-inspector',
    '--url', 'http://missing-session.invalid/private/page',
    '--selector', 'body',
    '--protected-url', 'http://missing-session.invalid/private/',
  ]);
  assert.equal(result.status, 4);
  assert.match(result.stderr, /web-inspector\.js' login/);
  assert.match(result.stderr, /--scope-url 'http:\/\/missing-session\.invalid\/private\/'/);
  assert.equal(result.stdout, '');
});

test('a missing session on the last page stops capture before any browser work', () => {
  const url = 'https://site.test/private';
  const out = path.join(root, 'capture');
  const result = run(['capture-html', '--url', 'https://site.test/', '--url', url, '--protected-url', url, '--out', out]);
  assert.equal(result.status, 4, result.stderr);
  assert.match(result.stderr, /login/);
  assert.equal(require('node:fs').existsSync(out), false);
});
