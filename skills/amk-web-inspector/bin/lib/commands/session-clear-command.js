'use strict';

const { Command } = require('../cli/command');
const { requireHttpUrl } = require('../cli/url');
const { CachePaths } = require('../config/paths');
const { SessionStore } = require('../auth/session-store');

class SessionClearCommand extends Command {
  usage() {
    return 'Usage: node web-inspector.js session-clear (--scope-url <URL> | --all) [--dry-run]';
  }

  parseArgs(argv) {
    const args = { scopeUrl: null, all: false, dryRun: false };
    for (let index = 0; index < argv.length; index++) {
      const arg = argv[index];
      if (arg === '--scope-url') args.scopeUrl = argv[++index];
      else if (arg === '--all') args.all = true;
      else if (arg === '--dry-run') args.dryRun = true;
      else if (arg === '--help' || arg === '-h') { this.printUsage(); process.exit(0); }
      else this.usageError(`Unknown argument: ${arg}`);
    }
    if (args.scopeUrl === undefined) this.usageError('Missing value for --scope-url <URL>.');
    if ((args.scopeUrl ? 1 : 0) + (args.all ? 1 : 0) !== 1) {
      this.usageError('Choose exactly one of --scope-url <URL> or --all.');
    }
    if (args.scopeUrl) args.scopeUrl = requireHttpUrl(args.scopeUrl, '--scope-url');
    return args;
  }

  async execute(args) {
    if (!args.dryRun) CachePaths.ensureState();
    const store = new SessionStore();
    const removed = args.dryRun
      ? store.previewClear(args.all ? null : args.scopeUrl)
      : store.clear(args.all ? null : args.scopeUrl);
    process.stdout.write(JSON.stringify({
      command: 'session-clear',
      dryRun: args.dryRun,
      scopeUrl: args.all ? null : args.scopeUrl,
      all: args.all,
      count: removed.length,
      removed,
    }, null, 2) + '\n');
  }
}

module.exports = { SessionClearCommand };
