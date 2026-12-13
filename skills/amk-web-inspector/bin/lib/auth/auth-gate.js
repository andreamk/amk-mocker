'use strict';

const { ProtectedAreas } = require('../config/protected-areas');
const { SessionStore } = require('./session-store');
const { SessionValidator } = require('./session-validator');
const { AuthRequiredError, CaptureError } = require('../cli/exit-codes');

class AuthGate {
  #store;
  #areas;

  constructor(opts = {}) {
    this.#store = opts.store || new SessionStore();
    this.#areas = opts.areas || ProtectedAreas.getInstance();
  }

  async resolve(url) {
    const area = this.#areas.protectingEntry(url);
    const session = this.#store.resolveEntry(url);
    if (!area) {
      return {
        storageState: session ? session.filePath : null,
        sessionPrefix: session ? session.prefix : null,
        area: null,
        targetUrl: url,
      };
    }
    if (session) {
      return {
        storageState: session.filePath,
        sessionPrefix: session.prefix,
        area,
        targetUrl: url,
      };
    }
    throw new AuthRequiredError(area, url);
  }

  async validate(page, authContext, opts = {}) {
    if (!authContext.area) return;
    const result = await SessionValidator.check(page, authContext.area, {
      expectedUrl: authContext.targetUrl,
      ...opts,
    });
    if (!result.valid) {
      if (!result.invalidate) throw new CaptureError(result.reason);
      this.#store.invalidate(authContext.sessionPrefix || authContext.area.prefix);
      throw new AuthRequiredError(authContext.area, authContext.targetUrl, result.reason);
    }
  }
}

module.exports = { AuthGate };
