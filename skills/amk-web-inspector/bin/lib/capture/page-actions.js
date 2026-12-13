'use strict';

/**
 * web-inspector — PageActions
 *
 * Runs a list of page-preparation actions on a ready-to-read Page before a
 * capture reads it: open toggles/menus/accordions so the screenshot, HTML dump
 * or DOM inspection sees the prepared state.
 *
 * The model is deliberately small and declarative — each step is:
 *
 *   { "selector": "<css>", "action": "click", "waitFor": "<css>" }
 *
 *   selector  the SET of elements to act on (CSS). The state filter lives IN
 *             the selector, which is what makes the step idempotent: e.g.
 *             ".accordion-header[aria-expanded=false]" matches only the closed
 *             ones, so already-open toggles are never clicked shut. Zero matches
 *             is a no-op (the desired state is already present), not an error.
 *   action    what to do to each match. First release: only "click".
 *   waitFor   (optional) CSS for the expected final state; we wait until a match
 *             exists before moving on.
 *
 * selector/waitFor are standard CSS handed straight to Playwright — no custom
 * predicate vocabulary. Operates on a Page (see PageSession); failures throw
 * CaptureError (exit 3), never touching process/console.
 */

const path = require('node:path');
const fs = require('node:fs');

const { CaptureError, UsageError } = require('../cli/exit-codes');

const SUPPORTED_ACTIONS = new Set(['click']);
const WAITFOR_TIMEOUT_MS = 5000;

class PageActions {
  #actions;

  /** @param {Array<{selector:string, action:string, waitFor?:string}>} actions validated steps */
  constructor(actions) {
    this.#actions = actions || [];
  }

  static get waitForTimeoutMs() {
    return WAITFOR_TIMEOUT_MS;
  }

  /**
   * Read + validate a `--actions` JSON file, returning the steps array.
   * Mirrors ColorPickerCommand#readPoints: bad file / bad shape → UsageError
   * (exit 1), so callers don't duplicate the validation.
   *
   * @param {string} actionsPath path to a JSON file shaped { "actions": [ ... ] }
   * @returns {Array<{selector:string, action:string, waitFor?:string}>}
   */
  static parseActionsFile(actionsPath) {
    const abs = path.resolve(actionsPath);
    if (!fs.existsSync(abs)) {
      throw new UsageError(`Actions file not found: ${abs}`);
    }
    let parsed;
    try {
      parsed = JSON.parse(fs.readFileSync(abs, 'utf8'));
    } catch (err) {
      throw new UsageError(`Actions file is not valid JSON: ${err.message}`);
    }
    if (!parsed || !Array.isArray(parsed.actions)) {
      throw new UsageError('Actions file must be an object with an "actions" array.');
    }
    if (parsed.actions.length === 0) {
      throw new UsageError('Actions array is empty.');
    }
    for (const [i, step] of parsed.actions.entries()) {
      PageActions.#validateStep(step, i);
    }
    return parsed.actions;
  }

  static #validateStep(step, i) {
    if (!step || typeof step !== 'object' || Array.isArray(step)) {
      throw new UsageError(`Action #${i} is invalid: ${JSON.stringify(step)}. Expected an object.`);
    }
    if (typeof step.selector !== 'string' || step.selector.trim() === '') {
      throw new UsageError(`Action #${i} is missing a non-empty "selector" string.`);
    }
    if (!SUPPORTED_ACTIONS.has(step.action)) {
      throw new UsageError(
        `Action #${i} has unsupported "action": ${JSON.stringify(step.action)}. ` +
        `Supported: ${[...SUPPORTED_ACTIONS].join(', ')}.`
      );
    }
    if (step.waitFor !== undefined && (typeof step.waitFor !== 'string' || step.waitFor.trim() === '')) {
      throw new UsageError(`Action #${i} has an invalid "waitFor"; expected a non-empty string.`);
    }
  }

  /**
   * Execute every step in order against a ready-to-read page.
   * @param {import('playwright').Page} page
   */
  async run(page) {
    for (const [i, step] of this.#actions.entries()) {
      await this.#runStep(page, step, i);
    }
  }

  async #runStep(page, step, i) {
    try {
      // The selector IS the filter: clicking every match is idempotent because
      // already-satisfied elements simply don't match (zero matches = no-op).
      //
      // Resolve element HANDLES (stable references to the DOM nodes), not
      // index-based locators: clicking a match often changes its state so it
      // leaves the selector's set, which would re-index a locator list and make
      // `.nth(k)` point at the wrong node (or none). Handles stay bound to their
      // original node regardless of how the live matches shift underneath.
      const handles = await page.locator(step.selector).elementHandles();
      try {
        for (const handle of handles) {
          await handle.click();
        }
      } finally {
        // Dispose every handle even if a click throws mid-iteration, so the
        // ones not yet reached don't leak before the session is torn down.
        await Promise.all(handles.map((h) => h.dispose().catch(() => {})));
      }
      if (step.waitFor) {
        // 'attached' = "a node matching the selector exists". The state filter
        // lives IN the selector (e.g. "[aria-expanded=true]"), so existence of
        // a match IS the final-state assertion — and unlike 'visible' it doesn't
        // depend on Playwright's visibility heuristics (zero-height rows mid-
        // animation, table-row display quirks), which the docs' own examples hit.
        await page.locator(step.waitFor).first()
          .waitFor({ state: 'attached', timeout: WAITFOR_TIMEOUT_MS });
      }
    } catch (err) {
      const where = step.waitFor ? `, waitFor "${step.waitFor}"` : '';
      throw new CaptureError(
        `Action #${i} (click "${step.selector}"${where}) failed: ${err.message}`
      );
    }
  }
}

module.exports = { PageActions };
