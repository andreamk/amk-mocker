'use strict';

const fs = require('node:fs');
const path = require('node:path');

const { Command } = require('../cli/command');
const { requireHttpUrl } = require('../cli/url');
const { EngineClient } = require('../engine/engine-client');
const { ScreenshotCapture } = require('../capture/screenshot-capture');
const { PageActions } = require('../capture/page-actions');
const { AuthGate } = require('../auth/auth-gate');

class ScreenshotCommand extends Command {
  usage() {
    return 'Usage: node web-inspector.js screenshot --url <URL> --out <path> [--selector <css>] [--actions <json-path>]';
  }

  parseArgs(argv) {
    const args = { url: null, out: null, selector: null, actionsPath: null };
    for (let index = 0; index < argv.length; index++) {
      const arg = argv[index];
      if (arg === '--url') args.url = argv[++index];
      else if (arg === '--out') args.out = argv[++index];
      else if (arg === '--selector') args.selector = argv[++index];
      else if (arg === '--actions') args.actionsPath = argv[++index];
      else if (arg === '--help' || arg === '-h') { this.printUsage(); process.exit(0); }
      else this.usageError(`Unknown argument: ${arg}`);
    }
    if (!args.url) this.usageError('Missing required argument: --url <URL>.');
    if (!args.out) this.usageError('Missing required argument: --out <path>.');
    if (args.selector === undefined) this.usageError('Missing value for --selector <css>.');
    if (args.actionsPath === undefined) this.usageError('Missing value for --actions <json-path>.');
    args.url = requireHttpUrl(args.url, '--url');
    args.actions = args.actionsPath ? PageActions.parseActionsFile(args.actionsPath) : null;
    return args;
  }

  async execute({ url, out, selector, actions }) {
    const outAbs = path.resolve(process.cwd(), out);
    fs.mkdirSync(path.dirname(outAbs), { recursive: true });
    const authGate = new AuthGate();
    const authContext = await authGate.resolve(url);
    const client = new EngineClient();
    let session;
    try {
      await client.connect();
      session = client.newSession({ storageState: authContext.storageState, actions });
      const page = await session.open(url);
      await authGate.validate(page, authContext);
      const result = await new ScreenshotCapture({ out: outAbs, selector }).run(page);
      process.stdout.write(JSON.stringify({
        command: 'screenshot', url, status: session.status, selector, ...result,
      }, null, 2) + '\n');
    } finally {
      if (session) await session.close();
      await client.close();
    }
  }
}

module.exports = { ScreenshotCommand };
