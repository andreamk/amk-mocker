'use strict';

const { SessionStore } = require('../auth/session-store');

class ProtectedAreas {
  #areas = [];

  protectingEntry(url) {
    let target;
    try { target = SessionStore.prefixOf(url); } catch { return null; }

    let broadest = null;
    for (const area of this.#areas) {
      if (!SessionStore.covers(area.prefix, target)) continue;
      if (!broadest || area.prefix.length < broadest.prefix.length) broadest = area;
    }
    return broadest;
  }

  #apply(urls) {
    this.#areas = urls.map((url) => ({
      url,
      label: url,
      prefix: SessionStore.prefixOf(url),
      authSelector: null,
    }));
    return this;
  }

  static #instance = new ProtectedAreas();

  static getInstance() {
    return ProtectedAreas.#instance;
  }

  static setProtectedUrls(urls) {
    return ProtectedAreas.#instance.#apply(urls);
  }
}

module.exports = { ProtectedAreas };
