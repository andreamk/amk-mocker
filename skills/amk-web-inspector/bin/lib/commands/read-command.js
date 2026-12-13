'use strict';

/**
 * web-inspector — ReadCommand
 *
 * CLI command for read: parses args, drives a BrowserEngine + PageSession +
 * PageReader, prints the JSON payload with the page's visible content as Markdown.
 */

const { Command } = require('../cli/command');
const { requireHttpUrl } = require('../cli/url');
const { EngineClient } = require('../engine/engine-client');
const { PageReader } = require('../capture/page-reader');
const { PageActions } = require('../capture/page-actions');
const { AuthGate } = require('../auth/auth-gate');

class ReadCommand extends Command {
  usage() {
    return 'Usage: node web-inspector.js read --url <URL> [--actions <json-path>]';
  }

  parseArgs(argv) {
    const args = { url: null, actionsPath: null };
    for (let i = 0; i < argv.length; i++) {
      const a = argv[i];
      if (a === '--url') args.url = argv[++i];
      else if (a === '--actions') args.actionsPath = argv[++i];
      else if (a === '--help' || a === '-h') { this.printUsage(); process.exit(0); }
      else this.usageError(`Unknown argument: ${a}`);
    }
    if (!args.url) this.usageError('Missing required argument: --url <URL>.');
    if (args.actionsPath === undefined) this.usageError('Missing value for --actions <json-path>.');
    args.url = requireHttpUrl(args.url, '--url');
    args.actions = args.actionsPath ? PageActions.parseActionsFile(args.actionsPath) : null;
    return args;
  }

  async execute(args) {
    const authGate = new AuthGate();
    const authContext = await authGate.resolve(args.url);

    const client = new EngineClient();
    let session;
    try {
      await client.connect();
      session = client.newSession({ storageState: authContext.storageState, actions: args.actions });
      const page = await session.open(args.url);
      await authGate.validate(page, authContext);
      const out = await new PageReader().run(page, { url: args.url, status: session.status });
      process.stdout.write(JSON.stringify(out, null, 2) + '\n');
    } finally {
      if (session) await session.close();
      await client.close();
    }
  }
}

module.exports = { ReadCommand };
