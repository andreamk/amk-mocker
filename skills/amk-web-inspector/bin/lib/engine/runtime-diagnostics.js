'use strict';

const fs = require('node:fs');
const { spawnSync } = require('node:child_process');

function errorText(error) {
  return error instanceof Error ? error.message : String(error || 'Unknown Chromium launch error');
}

function launchedExecutable(text) {
  const match = text.match(/<launching>\s+(?:"([^"]+)"|(\S+))/);
  return match ? (match[1] || match[2]) : '';
}

function missingLibrariesFromLdd(output) {
  return [...new Set(
    String(output)
      .split('\n')
      .map((line) => line.match(/^\s*(\S+)\s+=>\s+not found\s*$/))
      .filter(Boolean)
      .map((match) => match[1])
  )].sort();
}

function inspectMissingLibraries(executable, runLdd = spawnSync) {
  if (process.platform !== 'linux' || !executable || !fs.existsSync(executable)) return [];
  const result = runLdd('ldd', [executable], { encoding: 'utf8' });
  if (result.error) return [];
  return missingLibrariesFromLdd(`${result.stdout || ''}\n${result.stderr || ''}`);
}

function resolveExecutable(text, chromium) {
  const launched = launchedExecutable(text);
  if (launched) return launched;
  try {
    return chromium && chromium.executablePath ? chromium.executablePath() : '';
  } catch {
    return '';
  }
}

function missingLibraryFromError(text) {
  const match = text.match(/error while loading shared libraries:\s*([^:\s]+)/i);
  return match ? match[1] : '';
}

function missingSystemLibrariesDiagnostic(missingLibraries, skillDir = '<skill-dir>') {
  return {
    kind: 'missing-system-libraries',
    message: 'Chromium cannot start because operating-system libraries are missing.',
    stderr: [
      '',
      'Chromium is installed, but required operating-system libraries are missing.',
      '',
      'Missing libraries:',
      ...missingLibraries.map((library) => `  ${library}`),
      '',
      'Solution:',
      '  Install the system packages that provide these libraries in the execution environment.',
      '  To use Playwright\'s compatible dependency set, an operator with system-package privileges may run:',
      '',
      `    npx --no-install --prefix "${skillDir}" playwright install-deps chromium`,
      '',
      '  In a container, add the packages to the image definition and rebuild the image.',
      '  The skill does not install operating-system packages automatically.',
      '',
    ].join('\n'),
    missingLibraries,
  };
}

function diagnoseChromiumInstallation(chromium, options = {}) {
  let executable = '';
  try { executable = chromium.executablePath(); } catch {}
  if (!executable || !fs.existsSync(executable)) {
    return diagnoseChromiumLaunchFailure(
      new Error(`Chromium executable does not exist: ${executable || '(unknown path)'}`),
      { ...options, chromium }
    );
  }
  const missingLibraries = inspectMissingLibraries(executable, options.runLdd);
  return missingLibraries.length
    ? missingSystemLibrariesDiagnostic(missingLibraries, options.skillDir)
    : null;
}

function diagnoseChromiumLaunchFailure(error, options = {}) {
  const text = errorText(error);
  const executable = resolveExecutable(text, options.chromium);
  const missingLibraries = inspectMissingLibraries(executable, options.runLdd);
  const firstMissing = missingLibraryFromError(text);
  if (firstMissing && !missingLibraries.includes(firstMissing)) missingLibraries.push(firstMissing);
  missingLibraries.sort();

  if (missingLibraries.length) {
    return missingSystemLibrariesDiagnostic(missingLibraries, options.skillDir);
  }

  const executableMissing = /executable (?:doesn['’]t|does not) exist|\bENOENT\b/i.test(text)
    || (executable && !fs.existsSync(executable));
  if (executableMissing) {
    const initScript = options.initScript || '<skill-dir>/bin/init.js';
    return {
      kind: 'missing-browser',
      message: 'Chromium browser binary is missing.',
      stderr: [
        '',
        'Chromium browser binary is missing.',
        '',
        'Solution:',
        '  Reinstall the bundled browser runtime:',
        '',
        `    node "${initScript}" --force`,
        '',
      ].join('\n'),
      missingLibraries: [],
    };
  }

  if (/permission denied|operation not permitted|failed to move to new namespace|no usable sandbox/i.test(text)) {
    return {
      kind: 'execution-restricted',
      message: 'Chromium cannot start in the current execution environment.',
      stderr: [
        '',
        'Chromium is installed, but the execution environment blocked it from starting.',
        '',
        'Solution:',
        '  Allow Chromium child processes and the required sandbox or namespace operations, then retry.',
        '  Reinstalling the browser will not fix an execution restriction.',
        '',
        `Underlying error: ${text}`,
        '',
      ].join('\n'),
      missingLibraries: [],
    };
  }

  return {
    kind: 'unknown',
    message: 'Failed to launch Chromium.',
    stderr: [
      '',
      'Failed to launch Chromium for an unclassified reason.',
      '',
      'Solution:',
      '  Review the underlying Playwright error and correct the execution environment before retrying.',
      '',
      `Underlying error: ${text}`,
      '',
    ].join('\n'),
    missingLibraries: [],
  };
}

module.exports = {
  diagnoseChromiumInstallation,
  diagnoseChromiumLaunchFailure,
  launchedExecutable,
  missingLibrariesFromLdd,
};
