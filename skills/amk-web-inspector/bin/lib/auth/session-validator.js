'use strict';

const { SessionStore } = require('./session-store');

class SessionValidator {
  /**
   * Validate the rendered page without guessing from session age. Network and
   * browser errors propagate: an uncertain result must not delete a session.
   */
  static async check(page, area, opts = {}) {
    const finalUrl = page.url();
    let finalPrefix;
    try {
      finalPrefix = SessionStore.prefixOf(finalUrl);
    } catch {
      return { valid: false, invalidate: false, reason: `The browser ended on an invalid URL: ${finalUrl}` };
    }

    if (!SessionStore.covers(area.prefix, finalPrefix)) {
      return {
        valid: false,
        invalidate: true,
        reason: `The browser left the protected area and ended on ${finalUrl}`,
      };
    }

    if (opts.expectedUrl && !SessionValidator.#matchesTarget(finalUrl, opts.expectedUrl)) {
      return {
        valid: false,
        invalidate: false,
        reason: `The browser did not reach the requested page. Expected ${opts.expectedUrl}, ended on ${finalUrl}`,
      };
    }

    if (area.authSelector) {
      const count = await page.locator(area.authSelector).count();
      if (count === 0) {
        return {
          valid: false,
          invalidate: true,
          reason: `Authenticated marker not found: ${area.authSelector}`,
        };
      }
    }

    if (opts.requireContent) {
      const hasContent = await page.evaluate((overlayId) => {
        if (!document.body) return false;
        return Array.from(document.body.children).some((element) => {
          if (overlayId && element.id === overlayId) return false;
          return (element.textContent || '').trim().length > 0 || element.children.length > 0;
        });
      }, opts.overlayId || null);
      if (!hasContent) {
        return {
          valid: false,
          invalidate: false,
          reason: 'The protected target rendered an empty page. Navigate to the intended page before saving.',
        };
      }
    }

    return { valid: true, invalidate: false, reason: '' };
  }

  /** Match the requested route while allowing harmless extra response params. */
  static #matchesTarget(finalUrl, expectedUrl) {
    let final;
    let expected;
    try {
      final = new URL(finalUrl);
      expected = new URL(expectedUrl);
    } catch {
      return false;
    }

    const normalizePath = (value) => value.replace(/\/+$/, '') || '/';
    if (final.host !== expected.host || normalizePath(final.pathname) !== normalizePath(expected.pathname)) {
      return false;
    }

    for (const key of new Set(expected.searchParams.keys())) {
      const actualValues = final.searchParams.getAll(key);
      for (const value of expected.searchParams.getAll(key)) {
        if (!actualValues.includes(value)) return false;
      }
    }
    return true;
  }
}

module.exports = { SessionValidator };
