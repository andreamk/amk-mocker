'use strict';

const fs = require('node:fs');
const path = require('node:path');

const { Command } = require('../cli/command');
const { requireHttpUrl } = require('../cli/url');
const { BrowserEngine } = require('../engine/browser-engine');
const { EngineClient } = require('../engine/engine-client');
const { HtmlCapture, VALID_SCOPES } = require('../capture/html/html-capture');
const { ScreenshotCapture } = require('../capture/screenshot-capture');
const { PageActions } = require('../capture/page-actions');
const { AuthGate } = require('../auth/auth-gate');
const { UsageError } = require('../cli/exit-codes');

class CaptureHtmlCommand extends Command {
  usage() {
    return [
      'Usage: node web-inspector.js capture-html --url <URL> [--url <URL2> ...] --out <directory> [--with-js] [--scope <scope>] [--screenshots] [--actions <json-path>]',
      '',
      'Scopes: page-only (default), same-origin, full.',
    ].join('\n');
  }

  parseArgs(argv) {
    const args = {
      urls: [], out: null, withJs: false, scope: 'page-only', screenshots: false, actionsPath: null,
    };
    for (let index = 0; index < argv.length; index++) {
      const arg = argv[index];
      if (arg === '--url') args.urls.push(argv[++index]);
      else if (arg === '--out') args.out = argv[++index];
      else if (arg === '--with-js') args.withJs = true;
      else if (arg === '--scope') args.scope = argv[++index];
      else if (arg === '--screenshots') args.screenshots = true;
      else if (arg === '--actions') args.actionsPath = argv[++index];
      else if (arg === '--help' || arg === '-h') { this.printUsage(); process.exit(0); }
      else this.usageError(`Unknown argument: ${arg}`);
    }
    if (!args.urls.length) this.usageError('Missing required argument: --url <URL>.');
    if (!args.out) this.usageError('Missing required argument: --out <directory>.');
    args.urls = args.urls.map((url) => {
      if (!url) this.usageError('Missing value for --url <URL>.');
      return requireHttpUrl(url, '--url');
    });
    if (args.actionsPath === undefined) this.usageError('Missing value for --actions <json-path>.');
    if (!VALID_SCOPES.has(args.scope)) {
      throw new UsageError(`Invalid --scope: ${args.scope}. Use one of: ${[...VALID_SCOPES].join(', ')}`);
    }
    args.actions = args.actionsPath ? PageActions.parseActionsFile(args.actionsPath) : null;
    return args;
  }

  async execute({ urls, out, withJs, scope, screenshots, actions }) {
    const authGate = new AuthGate();
    const contexts = [];
    for (const url of urls) contexts.push(await authGate.resolve(url));
    const cheerio = BrowserEngine.loadModule('cheerio');
    const beautify = BrowserEngine.loadModule('js-beautify');
    const outAbs = path.resolve(process.cwd(), out);
    fs.mkdirSync(outAbs, { recursive: true });
    for (const subdir of withJs ? ['css', 'img', 'js', 'fonts'] : ['css', 'img', 'fonts']) {
      fs.mkdirSync(path.join(outAbs, subdir), { recursive: true });
    }

    const capture = new HtmlCapture({ out: outAbs, withJs, scope }, { cheerio, beautify });
    const client = new EngineClient();
    const pages = [];
    try {
      await client.connect();
      for (let index = 0; index < urls.length; index++) {
        const url = urls[index];
        const authContext = contexts[index];
        const session = client.newSession({ storageState: authContext.storageState, actions });
        try {
          const page = await session.prepare(url);
          capture.attach(page, url);
          await session.navigate(url);
          await authGate.validate(page, authContext);
          const name = `page${index + 1}`;
          const html = await capture.finalize(name);
          let screenshot = null;
          let dimensions = null;
          if (screenshots) {
            screenshot = path.join(outAbs, `${name}.png`);
            dimensions = await new ScreenshotCapture({ out: screenshot }).run(page);
          }
          pages.push({ url, status: session.status, html, screenshot, dimensions });
        } finally {
          await session.close();
        }
      }
    } finally {
      await client.close();
    }

    process.stdout.write(JSON.stringify({
      command: 'capture-html', out: outAbs, withJs, scope, screenshots, pages,
    }, null, 2) + '\n');
  }
}

module.exports = { CaptureHtmlCommand };
