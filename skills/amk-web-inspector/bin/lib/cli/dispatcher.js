'use strict';

const { ProtectedAreas } = require('../config/protected-areas');
const { InspectorError, EXIT } = require('./exit-codes');
const { requireHttpUrl } = require('./url');

const COMMANDS = {
  screenshot: () => require('../commands/screenshot-command').ScreenshotCommand,
  'capture-html': () => require('../commands/capture-html-command').CaptureHtmlCommand,
  'dom-inspector': () => require('../commands/dom-inspector-command').DomInspectorCommand,
  read: () => require('../commands/read-command').ReadCommand,
  'color-picker': () => require('../commands/color-picker-command').ColorPickerCommand,
  login: () => require('../commands/login-command').LoginCommand,
  'session-list': () => require('../commands/session-list-command').SessionListCommand,
  'session-clear': () => require('../commands/session-clear-command').SessionClearCommand,
  'engine-shutdown': () => require('../commands/engine-shutdown-command').EngineShutdownCommand,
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

    let rest;
    try {
      rest = Dispatcher.extractProtectedUrls(argv.slice(1));
    } catch (error) {
      if (error instanceof InspectorError) {
        if (error.stderr) process.stderr.write(`${error.stderr}\n`);
        process.exit(error.exitCode);
      }
      throw error;
    }
    return new (load())().main(rest);
  }

  static extractProtectedUrls(args) {
    const rest = [];
    const protectedUrls = [];
    for (let index = 0; index < args.length; index++) {
      if (args[index] !== '--protected-url') {
        rest.push(args[index]);
        continue;
      }
      const url = args[++index];
      if (!url) throw new InspectorError('Missing value for --protected-url', EXIT.USAGE);
      protectedUrls.push(requireHttpUrl(url, '--protected-url'));
    }
    ProtectedAreas.setProtectedUrls(protectedUrls);
    return rest;
  }

  #printUsage(stream) {
    stream.write([
      'Usage: node web-inspector.js <command> [args…] [--protected-url <URL> ...]',
      '',
      'Commands:',
      ...Object.keys(COMMANDS).map((name) => `  ${name}`),
      '',
    ].join('\n'));
  }
}

module.exports = { Dispatcher };
