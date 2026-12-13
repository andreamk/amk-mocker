'use strict';

const EXIT = Object.freeze({
  OK: 0,
  USAGE: 1,
  RUNTIME_MISSING: 2,
  OPERATION_FAILED: 3,
  ALREADY_EXISTS: 5,
});

class MockerError extends Error {
  constructor(message, exitCode, stderr) {
    super(message);
    this.name = 'MockerError';
    this.exitCode = exitCode;
    this.stderr = stderr !== undefined ? stderr : message;
  }
}

class UsageError extends MockerError {
  constructor(message, stderr) {
    super(message, EXIT.USAGE, stderr);
    this.name = 'UsageError';
  }
}

class RuntimeMissingError extends MockerError {
  constructor(message, stderr) {
    super(message, EXIT.RUNTIME_MISSING, stderr);
    this.name = 'RuntimeMissingError';
  }
}

module.exports = { EXIT, MockerError, UsageError, RuntimeMissingError };
