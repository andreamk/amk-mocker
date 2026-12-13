'use strict';

const fs = require('node:fs');
const path = require('node:path');

const { Command } = require('../cli/command');
const { UsageError } = require('../cli/exit-codes');
const { MockerRuntime } = require('../runtime/runtime');
const { Mockup } = require('../mockups/mockup');

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isFile(file) {
  try { return fs.statSync(file).isFile(); } catch { return false; }
}

function blankPageHtml(title) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(title)}</title>
</head>
<body>
</body>
</html>
`;
}

class CreateProjectCommand extends Command {
  usage() {
    return 'Usage: node mocker.js create-project --spec <json-path>';
  }

  parseArgs(argv) {
    let specPath = null;
    for (let index = 0; index < argv.length; index++) {
      if (argv[index] === '--spec') specPath = argv[++index];
      else if (argv[index] === '--help' || argv[index] === '-h') { this.printUsage(); process.exit(0); }
      else this.usageError(`Unknown argument: ${argv[index]}`);
    }
    if (!specPath) this.usageError('Missing required argument: --spec');
    return { spec: this.#readSpec(specPath) };
  }

  #readSpec(specPath) {
    const abs = path.resolve(specPath);
    let spec;
    try { spec = JSON.parse(fs.readFileSync(abs, 'utf8')); }
    catch (error) { throw new UsageError(`Cannot read project spec ${abs}: ${error.message}`); }
    if (!spec || !['new', 'fork'].includes(spec.operation)) {
      throw new UsageError('Project spec operation must be "new" or "fork".');
    }
    if (typeof spec.destination !== 'string' || !path.isAbsolute(spec.destination)) {
      throw new UsageError('Project spec destination must be an absolute path.');
    }
    if (!spec.descriptor || typeof spec.descriptor !== 'object' || Array.isArray(spec.descriptor)) {
      throw new UsageError('Project spec descriptor must be an object.');
    }
    if (spec.descriptor.pages !== undefined && !Array.isArray(spec.descriptor.pages)) {
      throw new UsageError('Project spec descriptor.pages must be an array.');
    }
    if (spec.operation === 'fork') {
      if (!spec.source || typeof spec.source.mock !== 'string' || !path.isAbsolute(spec.source.mock)) {
        throw new UsageError('Fork spec source.mock must be an absolute path.');
      }
      if (!/^(master|v\d+)$/.test(spec.source.variant || '')) {
        throw new UsageError('Fork spec source.variant must be master or vN.');
      }
    } else if (spec.capture && spec.capture.enabled) {
      this.#validateCapture(spec);
    }
    return spec;
  }

  #validateCapture(spec) {
    const capture = spec.capture;
    if (typeof capture.source_dir !== 'string' || !path.isAbsolute(capture.source_dir)) {
      throw new UsageError('Captured project spec requires absolute capture.source_dir.');
    }
    if (!capture.manifest || capture.manifest.command !== 'capture-html' || !Array.isArray(capture.manifest.pages)) {
      throw new UsageError('Captured project spec requires a capture-html manifest.');
    }
    const pages = Array.isArray(spec.descriptor.pages) ? spec.descriptor.pages : [];
    if (!pages.length) throw new UsageError('Captured project descriptor.pages must be non-empty.');
    if (capture.manifest.pages.length !== pages.length) {
      throw new UsageError('Capture manifest page count must match descriptor.pages.');
    }
    const root = path.resolve(capture.source_dir);
    capture.manifest.pages.forEach((page, index) => {
      const expectedHtml = path.join(root, `page${index + 1}.html`);
      const expectedPng = path.join(root, `page${index + 1}.png`);
      if (path.resolve(page.html || '') !== expectedHtml || !isFile(expectedHtml)) {
        throw new UsageError(`Capture manifest page ${index + 1} has an invalid or missing HTML artifact.`);
      }
      if (path.resolve(page.screenshot || '') !== expectedPng || !isFile(expectedPng)) {
        throw new UsageError(`Capture manifest page ${index + 1} has an invalid or missing screenshot artifact.`);
      }
      if (page.url !== pages[index].url) {
        throw new UsageError(`Capture manifest page ${index + 1} URL does not match descriptor.pages.`);
      }
    });
  }

  async execute({ spec }) {
    if (spec.operation === 'new' && !(spec.capture || {}).enabled) this.#normalizeBlankPages(spec.descriptor);
    const destination = path.resolve(spec.destination);
    if (fs.existsSync(destination)) throw new UsageError(`Folder already exists: ${destination}`);
    const parent = path.dirname(destination);
    fs.mkdirSync(parent, { recursive: true });
    const staging = fs.mkdtempSync(path.join(parent, `.${path.basename(destination)}.tmp-`));
    try {
      fs.copyFileSync(
        path.join(MockerRuntime.skillDir, 'templates', 'mocks-readme.template.md'),
        path.join(staging, 'README.md')
      );
      fs.writeFileSync(path.join(staging, 'descriptor.json'), JSON.stringify(spec.descriptor, null, 2) + '\n');
      const detail = spec.operation === 'fork'
        ? await this.#fork(spec, staging)
        : await this.#createNew(spec, staging);
      if (detail.fork) detail.fork.dest = destination;
      for (const key of ['captured', 'created']) {
        if (detail[key]) detail[key] = detail[key].map((file) => destination + file.slice(staging.length));
      }
      fs.renameSync(staging, destination);
      process.stdout.write(JSON.stringify({ operation: spec.operation, destination, ...detail }, null, 2) + '\n');
    } catch (error) {
      fs.rmSync(staging, { recursive: true, force: true });
      throw error;
    }
  }

  #normalizeBlankPages(descriptor) {
    const pages = Array.isArray(descriptor.pages) ? descriptor.pages : [];
    if (!pages.length) {
      descriptor.pages = [{ url: '', description: 'Page 1' }];
      return;
    }
    descriptor.pages = pages.map((page, index) => {
      const entry = page && typeof page === 'object' && !Array.isArray(page) ? page : {};
      return {
        ...entry,
        url: typeof entry.url === 'string' ? entry.url : '',
        description: typeof entry.description === 'string' && entry.description.trim()
          ? entry.description.trim() : `Page ${index + 1}`,
      };
    });
  }

  async #fork(spec, destination) {
    const cheerio = MockerRuntime.loadModule('cheerio');
    const result = new Mockup(spec.source.mock).fork(spec.source.variant, destination, { cheerio });
    return { source: spec.source, fork: result };
  }

  async #createNew(spec, destination) {
    const master = path.join(destination, 'master');
    if (!(spec.capture || {}).enabled) {
      fs.mkdirSync(master);
      const created = spec.descriptor.pages.map((page, index) => {
        const file = path.join(master, `page${index + 1}.html`);
        fs.writeFileSync(file, blankPageHtml(page.description));
        return file;
      });
      return { captured: [], created };
    }
    fs.cpSync(path.resolve(spec.capture.source_dir), master, { recursive: true });
    const captured = spec.capture.manifest.pages.flatMap((page, index) => [
      path.join(master, `page${index + 1}.html`),
      path.join(master, `page${index + 1}.png`),
    ]);
    return { captured };
  }
}

module.exports = { CreateProjectCommand };
