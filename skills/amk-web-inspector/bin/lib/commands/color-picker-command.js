'use strict';

/**
 * web-inspector — ColorPickerCommand
 *
 * CLI command for color-picker: parses args, reads + validates the points
 * file, drives a BrowserEngine + ColorPicker, prints the JSON payload.
 */

const path = require('node:path');
const fs = require('node:fs');

const { Command } = require('../cli/command');
const { BrowserEngine } = require('../engine/browser-engine');
const { ColorPicker } = require('../capture/color-picker');

class ColorPickerCommand extends Command {
  usage() {
    return [
      'Usage: node web-inspector.js color-picker --image <path> --points <json-path>',
      '',
      '  --points  Path to a JSON file shaped { "points": [ {"x":N,"y":N}, ... ] }',
    ].join('\n');
  }

  parseArgs(argv) {
    const args = { image: null, points: null };
    for (let i = 0; i < argv.length; i++) {
      const a = argv[i];
      if (a === '--image') args.image = argv[++i];
      else if (a === '--points') args.points = argv[++i];
      else if (a === '--help' || a === '-h') { this.printUsage(); process.exit(0); }
      else this.usageError(`Unknown argument: ${a}`);
    }
    if (!args.image) this.usageError('Missing required argument: --image');
    if (!args.points) this.usageError('Missing required argument: --points <json-path>');
    args.pointsList = this.#readPoints(args.points);
    return args;
  }

  #readPoints(pointsPath) {
    const abs = path.resolve(pointsPath);
    if (!fs.existsSync(abs)) this.usageError(`Points file not found: ${abs}`);
    let parsed;
    try {
      parsed = JSON.parse(fs.readFileSync(abs, 'utf8'));
    } catch (err) {
      this.usageError(`Points file is not valid JSON: ${err.message}`);
    }
    if (!parsed || !Array.isArray(parsed.points)) {
      this.usageError('Points file must be an object with a "points" array.');
    }
    if (parsed.points.length === 0) this.usageError('Points array is empty.');
    for (const [i, p] of parsed.points.entries()) {
      if (!p || !Number.isInteger(p.x) || !Number.isInteger(p.y) || p.x < 0 || p.y < 0) {
        this.usageError(`Point #${i} is invalid: ${JSON.stringify(p)}. Expected {x: int>=0, y: int>=0}.`);
      }
    }
    return parsed.points;
  }

  async execute(args) {
    const engine = new BrowserEngine();
    try {
      const result = await new ColorPicker(engine).run({ image: args.image, points: args.pointsList });
      process.stdout.write(JSON.stringify(result, null, 2) + '\n');
    } finally {
      await engine.close();
    }
  }

}

module.exports = { ColorPickerCommand };
