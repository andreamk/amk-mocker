'use strict';

/**
 * mocker — ForkVariantCommand
 *
 * CLI command for fork-variant: forks a mockup variant into a new mockup via
 * Mockup.fork() using Mocker's pinned Cheerio dependency.
 */

const path = require('node:path');

const { Command } = require('../cli/command');
const { MockerRuntime } = require('../runtime/runtime');
const { Mockup } = require('../mockups/mockup');
const { UsageError } = require('../cli/exit-codes');

class ForkVariantCommand extends Command {
  usage() {
    return 'Usage: node mocker.js fork-variant --source-mock <abs> --source-variant <vN|master> --dest-mock <abs>';
  }

  parseArgs(argv) {
    const args = { sourceMock: null, sourceVariant: null, destMock: null };
    for (let i = 0; i < argv.length; i++) {
      const a = argv[i];
      if (a === '--source-mock') args.sourceMock = argv[++i];
      else if (a === '--source-variant') args.sourceVariant = argv[++i];
      else if (a === '--dest-mock') args.destMock = argv[++i];
      else if (a === '--help' || a === '-h') { this.printUsage(); process.exit(0); }
      else throw new UsageError(`Unknown argument: ${a}`, `Unknown argument: ${a}`);
    }
    if (!args.sourceMock || !args.sourceVariant || !args.destMock) {
      throw new UsageError('missing args', this.usage());
    }
    if (!/^(master|v\d+)$/.test(args.sourceVariant)) {
      throw new UsageError(`Invalid --source-variant: ${args.sourceVariant}`,
        `Invalid --source-variant: ${args.sourceVariant}`);
    }
    args.sourceMock = path.resolve(args.sourceMock);
    args.destMock = path.resolve(args.destMock);
    return args;
  }

  async execute({ sourceMock, sourceVariant, destMock }) {
    const cheerio = MockerRuntime.loadModule('cheerio');
    const result = new Mockup(sourceMock).fork(sourceVariant, destMock, { cheerio });
    process.stdout.write(JSON.stringify(result, null, 2) + '\n');
  }
}

module.exports = { ForkVariantCommand };
