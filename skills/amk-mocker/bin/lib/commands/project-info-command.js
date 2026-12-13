'use strict';

/**
 * mocker — ProjectInfoCommand
 *
 * CLI command for project-info: recognizes a folder or reports an active mockup’s state.
 */

const path = require('node:path');

const { Command } = require('../cli/command');
const { Mockup } = require('../mockups/mockup');
const { UsageError } = require('../cli/exit-codes');

class ProjectInfoCommand extends Command {
  usage() {
    return 'Usage: node mocker.js project-info --folder <path> [--root-only] | --mock <mock-folder-abs> [--viewer-url <url>]';
  }

  parseArgs(argv) {
    if (argv[0] === '--folder') {
      const rootOnly = argv.length === 3 && argv[2] === '--root-only';
      if ((!rootOnly && argv.length !== 2) || !argv[1]?.trim() || argv[1] === '--root-only') this.usageError('Provide one folder path.');
      return { folder: argv[1], rootOnly };
    }
    const args = { mock: null, viewerUrl: null };
    for (let i = 0; i < argv.length; i++) {
      if (argv[i] === '--mock') args.mock = argv[++i];
      else if (argv[i] === '--viewer-url') args.viewerUrl = argv[++i];
      else if (argv[i] === '--help' || argv[i] === '-h') { this.printUsage(); process.exit(0); }
      else throw new UsageError(`Unknown argument: ${argv[i]}`, `Unknown argument: ${argv[i]}`);
    }
    if (!args.mock) throw new UsageError('missing --mock', this.usage());
    args.mock = path.resolve(args.mock);
    return args;
  }

  async execute({ folder, rootOnly, mock, viewerUrl }) {
    const result = folder ? await Mockup.inspectFolder(folder, rootOnly) : new Mockup(mock).info(viewerUrl);
    process.stdout.write(JSON.stringify(result, null, 2) + '\n');
  }
}

module.exports = { ProjectInfoCommand };
