'use strict';

const { Command } = require('../cli/command');
const { SessionStore } = require('../auth/session-store');

class SessionListCommand extends Command {
  usage() {
    return 'Usage: node web-inspector.js session-list';
  }

  parseArgs(argv) {
    if (argv.length === 1 && (argv[0] === '--help' || argv[0] === '-h')) {
      this.printUsage();
      process.exit(0);
    }
    if (argv.length) this.usageError(`Unknown argument: ${argv[0]}`);
    return {};
  }

  async execute() {
    const sessions = new SessionStore().list();
    process.stdout.write(JSON.stringify({ command: 'session-list', count: sessions.length, sessions }, null, 2) + '\n');
  }
}

module.exports = { SessionListCommand };
