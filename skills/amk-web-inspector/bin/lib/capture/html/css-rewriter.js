'use strict';

/**
 * web-inspector — CssRewriter
 *
 * Rewrites url(...) references in a CSS body to local archive paths, resolving
 * each against an AssetCollection. `localPrefix` reaches <out> from where the
 * CSS lives: "../" from a css/ file, "./" from inline <style> on the page.
 */

class CssRewriter {
  #assets;

  constructor(assets) {
    this.#assets = assets;
  }

  rewrite(cssBody, baseUrl, localPrefix) {
    return cssBody.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (match, quote, raw) => {
      if (raw.startsWith('data:') || raw.startsWith('#')) return match;
      let abs;
      try {
        abs = new URL(raw, baseUrl).toString();
      } catch {
        return match;
      }
      const local = this.#assets.localFor(abs);
      if (!local) return match;
      return `url("${localPrefix}${local}")`;
    });
  }
}

module.exports = { CssRewriter };
