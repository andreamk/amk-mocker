'use strict';

const path = require('node:path');
const { ViewerServer } = require('../viewer/viewer-server');

class ViewerCommand {
  static run() {
    return new ViewerCommand().main(process.argv.slice(2));
  }

  usage(stream = process.stderr) {
    stream.write('Usage: node viewer.js --mockups-dir <abs-path>\n');
  }

  parseArgs(argv) {
    const args = { mockupsDir: null };
    for (let index = 0; index < argv.length; index++) {
      const arg = argv[index];
      if (arg === '--mockups-dir') args.mockupsDir = argv[++index];
      else if (arg === '--help' || arg === '-h') { this.usage(process.stdout); process.exit(0); }
      else {
        process.stderr.write(`Unknown argument: ${arg}\n`);
        this.usage();
        process.exit(2);
      }
    }
    if (!args.mockupsDir) {
      this.usage();
      process.exit(2);
    }
    args.mockupsDir = path.resolve(args.mockupsDir);
    return args;
  }

  main(argv) {
    const { mockupsDir } = this.parseArgs(argv);
    new ViewerServer(mockupsDir).start();
  }
}

module.exports = { ViewerCommand };
