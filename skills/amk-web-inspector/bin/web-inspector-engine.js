#!/usr/bin/env node
'use strict';

const { EngineServer } = require('./lib/engine/engine-server');
const { EngineClient } = require('./lib/engine/engine-client');

function usage(stream = process.stdout) {
  stream.write('Usage: node web-inspector-engine.js [--shutdown]\n');
}

async function main(argv) {
  if (argv.includes('--help') || argv.includes('-h')) {
    if (argv.length !== 1) {
      usage(process.stderr);
      process.exit(1);
    }
    usage();
    return;
  }
  if (argv.some((arg) => arg !== '--shutdown') || argv.length > 1) {
    process.stderr.write(`Unknown or repeated argument: ${argv[0]}\n`);
    usage(process.stderr);
    process.exit(1);
  }
  if (argv[0] === '--shutdown') {
    const stopped = await new EngineClient().shutdownDaemon();
    process.stdout.write(JSON.stringify({ command: 'engine-shutdown', stopped }) + '\n');
    return;
  }
  await new EngineServer().start();
}

main(process.argv.slice(2)).catch((error) => {
  process.stderr.write(`Engine failed to start: ${error.message}\n`);
  process.exit(1);
});
