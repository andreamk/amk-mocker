#!/usr/bin/env node
/**
 * mocker — viewer
 *
 * Long-running HTTP server for the mockup stack.
 * Logic lives in lib/commands/viewer-command.js.
 *
 * Usage: node viewer.js --mockups-dir <abs-path>
 */
'use strict';
require('./lib/commands/viewer-command').ViewerCommand.run();
