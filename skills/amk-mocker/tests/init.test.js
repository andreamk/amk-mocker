'use strict';

const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

test('initialization migrates the existing stamp and keeps state private on subsequent runs', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'skill_amk-mocker_'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, 'bin'));
  fs.mkdirSync(path.join(root, 'node_modules'));
  const init = path.join(root, 'bin', 'init.js');
  fs.copyFileSync(path.resolve(__dirname, '../bin/init.js'), init);
  const lock = '{}';
  fs.writeFileSync(path.join(root, 'package-lock.json'), lock);
  const legacy = path.join(root, '.mocker-cache');
  fs.mkdirSync(legacy);
  const hash = crypto.createHash('sha256').update(lock).digest('hex');
  fs.writeFileSync(path.join(legacy, 'runtime-ready'), hash);
  const state = path.join(root, '.skill-state');
  const stamp = path.join(state, 'cache', 'runtime-ready');

  for (let i = 0; i < 3; i++) {
    if (i === 1) {
      fs.mkdirSync(legacy);
      fs.writeFileSync(path.join(legacy, 'keep'), 'unrelated');
      fs.renameSync(stamp, path.join(legacy, 'runtime-ready'));
    }
    const result = spawnSync(process.execPath, [init], { cwd: root, env: { ...process.env, PATH: '' }, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    if (!i) assert.equal(fs.existsSync(legacy), false);
    else assert.equal(fs.readFileSync(path.join(legacy, 'keep'), 'utf8'), 'unrelated');
    assert.deepEqual(fs.readdirSync(state).sort(), ['cache', 'config', 'data']);
    assert.equal(fs.readFileSync(stamp, 'utf8'), hash);
    if (process.platform !== 'win32') {
      for (const dir of ['', 'cache', 'config', 'data']) {
        assert.equal(fs.statSync(path.join(state, dir)).mode & 0o777, 0o700);
      }
      assert.equal(fs.statSync(stamp).mode & 0o777, 0o600);
    }
  }
});

test('first setup waits for approval and welcomes once after a successful installation', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'skill_amk-mocker_'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, 'bin'));
  const init = path.join(root, 'bin/init.js');
  fs.copyFileSync(path.resolve(__dirname, '../bin/init.js'), init);
  fs.writeFileSync(path.join(root, 'package-lock.json'), '{}');
  const env = { ...process.env, PATH: '' };
  const run = (...args) => spawnSync(process.execPath, [init, ...args], { cwd: root, env, encoding: 'utf8' });
  const state = path.join(root, '.skill-state');
  const marker = path.join(state, 'data/setup-complete');
  const required = { status: 'setup-required', firstRun: true };
  assert.deepEqual(JSON.parse(run().stdout), required);
  assert.equal(fs.existsSync(state), false);
  assert.notEqual(run('--install').status, 0);
  assert.equal(fs.existsSync(marker), false);
  assert.deepEqual(JSON.parse(run().stdout), required);

  fs.writeFileSync(path.join(root, 'package.json'), '{"name":"fixture","version":"1.0.0"}');
  fs.writeFileSync(path.join(root, 'package-lock.json'), '{"lockfileVersion":3,"packages":{"":{}}}');
  env.PATH = process.env.PATH;
  env.npm_config_offline = 'true';
  const result = run('--install');
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), { status: 'ready', firstRun: true });
  if (process.platform !== 'win32') assert.equal(fs.statSync(marker).mode & 0o777, 0o600);
  fs.mkdirSync(path.join(root, 'node_modules'), { recursive: true });
  env.PATH = '';
  const again = run();
  assert.equal(again.status, 0, again.stderr);
  assert.equal(again.stdout, '');
  fs.rmSync(path.join(state, 'cache'), { recursive: true });
  assert.deepEqual(JSON.parse(run().stdout), { status: 'setup-required', firstRun: false });
});
