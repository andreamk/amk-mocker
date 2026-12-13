'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');

const {
  diagnoseChromiumInstallation,
  diagnoseChromiumLaunchFailure,
  launchedExecutable,
  missingLibrariesFromLdd,
} = require('../bin/lib/engine/runtime-diagnostics');

const PORTABLE_SKILL = path.join(path.sep, 'portable', 'skill');
const INIT_SCRIPT = path.join(PORTABLE_SKILL, 'bin', 'init.js');

test('extracts the launched Chromium executable from Playwright diagnostics', () => {
  const executable = path.join(path.sep, 'runtime', 'chrome-headless-shell');
  assert.equal(
    launchedExecutable(`<launching> ${executable} --headless --no-sandbox`),
    executable
  );
});

test('collects every unique missing library reported by ldd', () => {
  assert.deepEqual(missingLibrariesFromLdd(`
    libnss3.so => not found
    libX11.so.6 => not found
    libnss3.so => not found
    libc.so.6 => /lib/libc.so.6 (0x1)
  `), ['libX11.so.6', 'libnss3.so']);
});

test('installation diagnostic checks the full Chromium executable with ldd', () => {
  const executable = path.resolve(__filename);
  const diagnostic = diagnoseChromiumInstallation(
    { executablePath: () => executable },
    {
      skillDir: PORTABLE_SKILL,
      initScript: INIT_SCRIPT,
      runLdd: () => ({
        stdout: 'libcups.so.2 => not found\nlibcairo.so.2 => not found\n',
        stderr: '',
      }),
    }
  );

  assert.equal(diagnostic.kind, 'missing-system-libraries');
  assert.deepEqual(diagnostic.missingLibraries, ['libcairo.so.2', 'libcups.so.2']);
  assert.match(diagnostic.stderr, /playwright install-deps chromium/);
});

test('missing-library diagnostic lists all libraries and an environment solution', () => {
  const executable = path.resolve(__filename);
  const diagnostic = diagnoseChromiumLaunchFailure(
    new Error(`<launching> ${executable} --headless\nerror while loading shared libraries: libnss3.so: cannot open shared object file`),
    {
      skillDir: PORTABLE_SKILL,
      initScript: INIT_SCRIPT,
      runLdd: () => ({
        stdout: 'libnss3.so => not found\nlibX11.so.6 => not found\n',
        stderr: '',
      }),
    }
  );

  assert.equal(diagnostic.kind, 'missing-system-libraries');
  assert.deepEqual(diagnostic.missingLibraries, ['libX11.so.6', 'libnss3.so']);
  assert.match(diagnostic.stderr, /playwright install-deps chromium/);
  assert.match(diagnostic.stderr, /does not install operating-system packages automatically/);
  assert.doesNotMatch(diagnostic.stderr, /init\.js" --force/);
});

test('missing-browser diagnostic recommends only a forced runtime reinstall', () => {
  const missingExecutable = path.join(path.sep, 'missing', 'chrome');
  const diagnostic = diagnoseChromiumLaunchFailure(
    new Error(`browserType.launch: Executable doesn't exist at ${missingExecutable}`),
    {
      skillDir: PORTABLE_SKILL,
      initScript: INIT_SCRIPT,
    }
  );

  assert.equal(diagnostic.kind, 'missing-browser');
  assert.ok(diagnostic.stderr.includes(`node "${INIT_SCRIPT}" --force`));
  assert.doesNotMatch(diagnostic.stderr, /install-deps/);
});

test('execution restriction diagnostic does not recommend reinstalling Chromium', () => {
  const diagnostic = diagnoseChromiumLaunchFailure(
    new Error('Failed to move to new namespace: Operation not permitted'),
    {
      skillDir: PORTABLE_SKILL,
      initScript: INIT_SCRIPT,
    }
  );

  assert.equal(diagnostic.kind, 'execution-restricted');
  assert.match(diagnostic.stderr, /Allow Chromium child processes/);
  assert.match(diagnostic.stderr, /Reinstalling the browser will not fix/);
});
