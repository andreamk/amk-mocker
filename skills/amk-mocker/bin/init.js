#!/usr/bin/env node
'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const skillDir = path.resolve(__dirname, '..');
const stateDir = path.join(skillDir, '.skill-state');
const stampPath = path.join(stateDir, 'cache', 'runtime-ready');

function usage(stream = process.stdout) {
  stream.write('Usage: node init.js [--force]\n');
}

function fail(message, code) {
  process.stderr.write(`${message}\n`);
  process.exit(code);
}

function prepareState() {
  for (const name of ['', 'config', 'data', 'cache']) {
    const dir = path.join(stateDir, name);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { mode: 0o700 });
    if (!fs.lstatSync(dir).isDirectory()) fail(`Expected a private directory: ${dir}`, 3);
    fs.chmodSync(dir, 0o700);
  }

  // Only migrate the known stamp. Leave any unrelated files untouched.
  const legacy = path.join(skillDir, '.mocker-cache');
  if (fs.lstatSync(legacy, { throwIfNoEntry: false })?.isDirectory()) {
    const oldStamp = path.join(legacy, 'runtime-ready');
    if (!fs.existsSync(stampPath) && fs.lstatSync(oldStamp, { throwIfNoEntry: false })?.isFile()) {
      fs.renameSync(oldStamp, stampPath);
    }
    if (fs.readdirSync(legacy).length === 0) fs.rmdirSync(legacy);
  }
  const stamp = fs.lstatSync(stampPath, { throwIfNoEntry: false });
  if (stamp && !stamp.isFile()) fail(`Expected a regular file: ${stampPath}`, 3);
  if (stamp) fs.chmodSync(stampPath, 0o600);
}

function lockState() {
  try {
    return crypto.createHash('sha256')
      .update(fs.readFileSync(path.join(skillDir, 'package-lock.json')))
      .digest('hex');
  } catch (error) {
    fail(`Cannot read package-lock.json: ${error.message}`, 3);
  }
}

function install() {
  const result = spawnSync('npm', ['ci', '--prefix', skillDir], {
    cwd: skillDir,
    stdio: ['ignore', process.stderr, process.stderr],
  });
  if (result.error) fail(`Failed to run npm: ${result.error.message}`, 3);
  if (result.status !== 0) process.exit(result.status || 1);
}

function main(argv) {
  if (argv.includes('--help') || argv.includes('-h')) {
    if (argv.length !== 1) fail('Help cannot be combined with other arguments.', 2);
    usage();
    return;
  }
  if (argv.length > 1 || (argv.length === 1 && argv[0] !== '--force')) {
    usage(process.stderr);
    process.exit(2);
  }
  const force = argv[0] === '--force';
  const expected = lockState();
  prepareState();
  let installed = '';
  try { installed = fs.readFileSync(stampPath, 'utf8').trim(); } catch {}
  if (!force && fs.existsSync(path.join(skillDir, 'node_modules')) && installed === expected) return;
  install();
  fs.writeFileSync(stampPath, `${expected}\n`, { mode: 0o600 });
}

try {
  main(process.argv.slice(2));
} catch (error) {
  fail(`Cannot initialize Mocker: ${error.message}`, 3);
}
