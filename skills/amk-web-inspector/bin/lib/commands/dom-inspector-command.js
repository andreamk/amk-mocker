'use strict';

/**
 * web-inspector — DomInspectorCommand
 *
 * CLI command for dom-inspector: parses args, drives a BrowserEngine +
 * PageSession + DomInspection, prints the JSON payload.
 */

const { Command } = require('../cli/command');
const { requireHttpUrl } = require('../cli/url');
const { EngineClient } = require('../engine/engine-client');
const { DomInspection } = require('../capture/dom-inspection');
const { PageActions } = require('../capture/page-actions');
const { AuthGate } = require('../auth/auth-gate');

class DomInspectorCommand extends Command {
  usage() {
    return 'Usage: node web-inspector.js dom-inspector --url <URL> --selector <css> [--selector <css>...] [--props <list|all|non-default>] [--max <N>] [--actions <json-path>]';
  }

  parseArgs(argv) {
    const args = { url: null, selectors: [], props: '', max: DomInspection.maxNodesPerSelector, actionsPath: null };
    for (let i = 0; i < argv.length; i++) {
      const a = argv[i];
      if (a === '--url') args.url = argv[++i];
      else if (a === '--selector') args.selectors.push(argv[++i]);
      else if (a === '--props') args.props = argv[++i];
      else if (a === '--actions') args.actionsPath = argv[++i];
      else if (a === '--max') {
        const raw = argv[++i];
        const n = Number(raw);
        if (!Number.isInteger(n) || n < 1) {
          this.usageError(`Invalid --max value: ${raw}. Expected a positive integer.`);
        }
        args.max = n;
      }
      else if (a === '--help' || a === '-h') { this.printUsage(); process.exit(0); }
      else this.usageError(`Unknown argument: ${a}`);
    }
    if (!args.url) this.usageError('Missing required argument: --url <URL>.');
    if (args.selectors.length === 0) this.usageError('Missing required argument: --selector <css>.');
    if (args.selectors.some((selector) => !selector)) this.usageError('Missing value for --selector <css>.');
    if (args.props === undefined) this.usageError('Missing value for --props <list|all|non-default>.');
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
      const inspection = new DomInspection({ selectors: args.selectors, props: args.props, max: args.max });
      const out = await inspection.run(page, { url: args.url, status: session.status });
      process.stdout.write(JSON.stringify(out, null, 2) + '\n');
    } finally {
      if (session) await session.close();
      await client.close();
    }
  }
}

module.exports = { DomInspectorCommand };
