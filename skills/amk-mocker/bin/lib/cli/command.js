'use strict';

/**
 * mocker — Command base class
 *
 * Base for each one-shot command. A subclass declares its argument parsing and
 * its work; this base owns the run loop and the error→exit-code translation.
 * The dispatcher (lib/cli/dispatcher.js) instantiates the matching subclass and
 * calls main(argv); the standalone static run() is kept for direct use.
 *
 * Subclasses implement:
 *   usage()            -> string printed on stderr for --help / bad args
 *   parseArgs(argv)    -> parsed args object (argv = process.argv.slice(2));
 *                         throw UsageError for bad args (exit 1)
 *   async execute(args)-> does the work; prints the contractual stdout itself
 *
 * Parsing helpers (usageError, printUsage) keep the historical stderr text
 * identical to the pre-refactor scripts — the CLI contract must not drift.
 */

const { MockerError, UsageError, EXIT } = require('./exit-codes');

class Command {
  /** Convenience: instantiate and run with process.argv. */
  static run() {
    return new this().main(process.argv.slice(2));
  }

  /** @returns {string} usage text (no trailing newline) */
  usage() {
    return '';
  }

  /** Print command help to stdout. */
  printUsage() {
    const usage = this.usage();
    if (usage) process.stdout.write(`${usage}\n`);
  }

  /** Throw a UsageError after printing the message + usage (exit 1). */
  usageError(message) {
    throw new UsageError(message, `${message}\n${this.usage()}`);
  }

  /**
   * Parse argv into an args object. Override in subclasses.
   * @param {string[]} argv  process.argv.slice(2)
   */
  parseArgs(argv) { // eslint-disable-line no-unused-vars
    return {};
  }

  /** Do the work. Override in subclasses. */
  async execute(args) { // eslint-disable-line no-unused-vars
    throw new Error('execute() not implemented');
  }

  /**
   * Run loop: parse → execute, translating typed errors to stderr + exit code.
   * A MockerError prints its carried stderr and exits with its code; any other
   * error becomes exit 3 with an operation-failed diagnostic.
   */
  async main(argv) {
    let args;
    try {
      args = this.parseArgs(argv);
    } catch (err) {
      return this.#fail(err, EXIT.USAGE);
    }
    try {
      await this.execute(args);
    } catch (err) {
      return this.#fail(err, EXIT.OPERATION_FAILED);
    }
  }

  #fail(err, fallbackCode) {
    if (err instanceof MockerError) {
      if (err.stderr) console.error(err.stderr);
      process.exit(err.exitCode);
    }
    console.error(`Operation failed: ${err && err.message ? err.message : String(err)}`);
    process.exit(fallbackCode);
  }
}

module.exports = { Command };
