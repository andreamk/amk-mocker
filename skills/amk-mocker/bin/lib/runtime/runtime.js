'use strict';

const path = require('node:path');
const { RuntimeMissingError } = require('../cli/exit-codes');

const SKILL_DIR = path.resolve(__dirname, '..', '..', '..');
const INIT_SCRIPT = path.join(SKILL_DIR, 'bin', 'init.js');

class MockerRuntime {
  static get skillDir() {
    return SKILL_DIR;
  }

  static loadModule(name) {
    try {
      return require(path.join(SKILL_DIR, 'node_modules', name));
    } catch {
      throw new RuntimeMissingError(
        `Mocker runtime is incomplete: ${name} is missing.`,
        `Mocker runtime is incomplete: ${name} is missing.\nAfter approval, run: node "${INIT_SCRIPT}" --force`
      );
    }
  }
}

module.exports = { MockerRuntime };
