'use strict';

/**
 * mocker — NewVariantCommand
 *
 * CLI command for new-variant: scaffolds the next variant via Mockup.createNext().
 */

const path = require('node:path');

const { Command } = require('../cli/command');
const { Mockup } = require('../mockups/mockup');
const { UsageError } = require('../cli/exit-codes');

class NewVariantCommand extends Command {
  usage() {
    return 'Usage: node mocker.js new-variant --mock <mock-folder-abs>';
  }

  parseArgs(argv) {
    const args = { mock: null };
    for (let i = 0; i < argv.length; i++) {
      if (argv[i] === '--mock') args.mock = argv[++i];
      else if (argv[i] === '--help' || argv[i] === '-h') { this.printUsage(); process.exit(0); }
      else throw new UsageError(`Unknown argument: ${argv[i]}`, `Unknown argument: ${argv[i]}`);
    }
    if (!args.mock) throw new UsageError('missing --mock', this.usage());
    args.mock = path.resolve(args.mock);
    return args;
  }

  async execute({ mock }) {
    const result = new Mockup(mock).createNext();
    process.stdout.write(JSON.stringify(result, null, 2) + '\n');
  }
}

module.exports = { NewVariantCommand };
