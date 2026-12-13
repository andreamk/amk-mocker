'use strict';

const { EXIT } = require('./exit-codes');

const COMMANDS = {
  'new-variant': () => require('../commands/new-variant-command').NewVariantCommand,
  'fork-variant': () => require('../commands/fork-variant-command').ForkVariantCommand,
  'project-info': () => require('../commands/project-info-command').ProjectInfoCommand,
  'create-project': () => require('../commands/create-project-command').CreateProjectCommand,
};

class Dispatcher {
  static run() {
    return new Dispatcher().main(process.argv.slice(2));
  }

  async main(argv) {
    const command = argv[0];
    if (!command || command === '--help' || command === '-h') {
      this.#printUsage(command ? process.stdout : process.stderr);
      process.exit(command ? EXIT.OK : EXIT.USAGE);
    }
    const load = COMMANDS[command];
    if (!load) {
      process.stderr.write(`Unknown command: ${command}\n`);
      this.#printUsage(process.stderr);
      process.exit(EXIT.USAGE);
    }
    return new (load())().main(argv.slice(1));
  }

  #printUsage(stream) {
    stream.write([
      'Usage: node mocker.js <command> [args…]',
      '',
      'Commands:',
      ...Object.keys(COMMANDS).map((name) => `  ${name}`),
      '',
    ].join('\n'));
  }
}

module.exports = { Dispatcher };
