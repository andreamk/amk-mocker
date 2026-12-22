#!/usr/bin/env node
'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const {
  diagnoseChromiumInstallation,
  diagnoseChromiumLaunchFailure,
} = require('./lib/engine/runtime-diagnostics');

const skillDir = path.resolve(__dirname, '..');
const { CachePaths } = require('./lib/config/paths');
const stampPath = path.join(CachePaths.cacheDir, 'runtime-ready');

function usage(stream = process.stdout) {
  stream.write('Usage: node init.js [--install | --force]\n');
}

function fail(message, code) {
  process.stderr.write(`${message}\n`);
  process.exit(code);
}

function commandExists(command) {
  const result = spawnSync(command, ['--version'], { stdio: 'ignore' });
  return !result.error && result.status === 0;
}

function run(command, args) {
  const result = spawnSync(command, args, {
    cwd: skillDir,
    stdio: ['ignore', process.stderr, process.stderr],
  });
  if (result.error) fail(`Failed to run ${command}: ${result.error.message}`, 3);
  if (result.status !== 0) process.exit(result.status || 1);
}

function lockState() {
  const lockPath = path.join(skillDir, 'package-lock.json');
  try {
    return crypto.createHash('sha256').update(fs.readFileSync(lockPath)).digest('hex');
  } catch (error) {
    fail(`Cannot read package-lock.json: ${error.message}`, 3);
  }
}

async function verifyChromiumRuntime() {
  let chromium;
  try {
    ({ chromium } = require(path.join(skillDir, 'node_modules', 'playwright')));
  } catch (error) {
    fail([
      'Web Inspector runtime is incomplete: Playwright cannot be loaded.',
      '',
      'Solution:',
      `  Run: node "${path.join(skillDir, 'bin', 'init.js')}" --force`,
      '',
      `Underlying error: ${error.message}`,
    ].join('\n'), 3);
  }

  const installationDiagnostic = diagnoseChromiumInstallation(chromium, {
    skillDir,
    initScript: path.join(skillDir, 'bin', 'init.js'),
  });
  if (installationDiagnostic) fail(installationDiagnostic.stderr, 3);

  let browser;
  try {
    browser = await chromium.launch();
  } catch (error) {
    const diagnostic = diagnoseChromiumLaunchFailure(error, {
      chromium,
      skillDir,
      initScript: path.join(skillDir, 'bin', 'init.js'),
    });
    fail(diagnostic.stderr, 3);
  } finally {
    if (browser) await browser.close();
  }
}

async function main(argv) {
  if (argv.includes('--help') || argv.includes('-h')) {
    if (argv.length !== 1) fail('Help cannot be combined with other arguments.', 2);
    usage();
    return;
  }
  if (argv.length > 1 || (argv.length === 1 && !['--install', '--force'].includes(argv[0]))) {
    usage(process.stderr);
    process.exit(2);
  }
  const force = argv[0] === '--force';
  const missing = ['node', 'npm', 'npx'].filter((command) => !commandExists(command));
  if (missing.length) {
    fail(
      `Missing required commands: ${missing.join(' ')}\n` +
      'Install the missing tools, satisfy the Node.js version declared in package.json, and run init.js again.',
      3
    );
  }

  const expected = lockState();
  CachePaths.ensureState();
  let installed = '';
  try { installed = fs.readFileSync(stampPath, 'utf8').trim(); } catch {}
  if (!force && fs.existsSync(path.join(skillDir, 'node_modules')) && installed === expected) {
    await verifyChromiumRuntime();
    return;
  }

  if (!argv.length) {
    process.stdout.write('{"status":"setup-required"}\n');
    return;
  }
  run('npm', ['ci', '--ignore-scripts', '--prefix', skillDir]);
  const playwrightArgs = ['--no-install', '--prefix', skillDir, 'playwright', 'install'];
  if (force) playwrightArgs.push('--force');
  playwrightArgs.push('chromium');
  run('npx', playwrightArgs);
  await verifyChromiumRuntime();
  fs.writeFileSync(stampPath, `${expected}\n`, { mode: 0o600 });
}

main(process.argv.slice(2)).catch((error) => {
  fail(`Web Inspector runtime verification failed: ${error.message}`, 3);
});
