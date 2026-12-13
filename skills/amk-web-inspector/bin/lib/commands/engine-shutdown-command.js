'use strict';

const { Command } = require('../cli/command');
const { EngineClient } = require('../engine/engine-client');

class EngineShutdownCommand extends Command {
  usage() {
    return 'Usage: node web-inspector.js engine-shutdown';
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
    const stopped = await new EngineClient().shutdownDaemon();
    process.stdout.write(JSON.stringify({ command: 'engine-shutdown', stopped }, null, 2) + '\n');
  }
}

module.exports = { EngineShutdownCommand };
