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
