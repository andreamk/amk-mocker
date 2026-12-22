'use strict';

/**
 * web-inspector — HtmlRewriter
 *
 * Owns a cheerio document and rewrites all asset references inside it against
 * an AssetCollection: <link>/<img>/<script> URLs, srcset, inline <style>
 * url(...), and — outside `full` scope — replaces <iframe> with a sized
 * placeholder so the standalone page doesn't try to load external frames.
 */

const { CssRewriter } = require('./css-rewriter');

class HtmlRewriter {
  #pageUrl;
  #assets;
  #withJs;
  #scope;
  #$;

  /**
   * @param {string} html
   * @param {string} pageUrl
   * @param {import('./asset-collection').AssetCollection} assets
   * @param {object} cheerio
   * @param {{ withJs?: boolean, scope?: string }} options
   */
  constructor(html, pageUrl, assets, cheerio, options = {}) {
    this.#pageUrl = pageUrl;
    this.#assets = assets;
    this.#withJs = options.withJs || false;
    this.#scope = options.scope || 'page-only';
    this.#$ = cheerio.load(html, { decodeEntities: false });
  }

  /** Run all rewrite passes and return the serialized HTML. */
  render() {
    if (this.#scope !== 'full') this.#replaceIframes();
    this.#rewriteLinks();
    this.#rewriteScripts();
    this.#rewriteImages();
    this.#rewriteSrcsets();
    this.#rewriteInlineStyles();
    return this.#$.html();
  }

  #rewriteAttr($el, attr) {
    const value = $el.attr(attr);
    if (!value || value.trimStart().startsWith('#')) return;
    const url = URL.parse(value, this.#pageUrl);
    if (url?.protocol === 'data:') return;
    if (!url || !['http:', 'https:'].includes(url.protocol)) {
      $el.removeAttr(attr);
      return;
    }
    const local = this.#assets.localFor(url.href);
    if (!local) return;
    $el.attr(attr, `./${local}`);
  }

  #replaceIframes() {
    const $ = this.#$;
    const pageOrigin = new URL(this.#pageUrl).origin;
    $('iframe').each((_, el) => {
      const $el = $(el);
      const src = $el.attr('src') || '';
      let iframeOrigin = null;
      try { iframeOrigin = new URL(src, this.#pageUrl).origin; } catch { /* keep null */ }

      if (this.#scope === 'same-origin' && iframeOrigin === pageOrigin) return;

      const origStyle = $el.attr('style') || '';
      const widthAttr = $el.attr('width');
      const heightAttr = $el.attr('height');
      const title = $el.attr('title') || src || 'embedded content';

      const parts = [];
      if (origStyle) parts.push(origStyle.replace(/;\s*$/, ''));
      if (widthAttr && !/\bwidth\s*:/.test(origStyle)) parts.push(`width:${widthAttr}px`);
      if (heightAttr && !/\bheight\s*:/.test(origStyle)) parts.push(`height:${heightAttr}px`);
      if (!/transform-origin/.test(origStyle)) parts.push('transform-origin:top left');
      const styleStr = parts.filter(Boolean).join(';');

      const $placeholder = $('<div class="web-inspector-iframe-placeholder"></div>');
      if (styleStr) $placeholder.attr('style', styleStr);
      $placeholder.attr('data-iframe-src', src);
      $placeholder.attr('aria-label', `iframe placeholder: ${title}`);
      $placeholder.html('<span class="web-inspector-iframe-placeholder__label">iframe placeholder</span>');
      $el.replaceWith($placeholder);
    });

    const placeholderCss = `
      .web-inspector-iframe-placeholder{display:flex;align-items:flex-start;justify-content:center;
        box-sizing:border-box;border:1px dashed #b8a99a;color:#5a4a3e;
        font:600 18px/1.3 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;
        background-color:#faf5ef;
        background-image:repeating-linear-gradient(135deg,
          rgba(184,169,154,.18) 0,rgba(184,169,154,.18) 6px,
          transparent 6px,transparent 14px);
        text-align:center;padding:24px 12px;overflow:hidden;
        text-transform:uppercase;letter-spacing:.08em;}
      .web-inspector-iframe-placeholder__label{max-width:90%;}
    `.trim();
    const $existingStyle = $('head style[data-web-inspector-placeholder]');
    if ($existingStyle.length === 0) {
      $('head').append(`<style data-web-inspector-placeholder>${placeholderCss}</style>`);
    }
  }

  #rewriteLinks() {
    const $ = this.#$;
    const skipRel = /\b(canonical|alternate|dns-prefetch|preconnect)\b/i;
    $('link[href]').each((_, el) => {
      const $el = $(el);
      const rel = $el.attr('rel') || '';
      if (skipRel.test(rel)) return;
      if (!this.#withJs && /\b(modulepreload|preload)\b/i.test(rel)) {
        const asAttr = $el.attr('as');
        if (rel.includes('modulepreload') || asAttr === 'script') {
          $el.remove();
          return;
        }
      }
      this.#rewriteAttr($el, 'href');
    });
  }

  #rewriteScripts() {
    const $ = this.#$;
    if (this.#withJs) {
      $('script[src]').each((_, el) => this.#rewriteAttr($(el), 'src'));
    } else {
      // Captured DOM is already hydrated; standalone page renders without JS.
      $('script').remove();
    }
  }

  #rewriteImages() {
    const $ = this.#$;
    $('img[src]').each((_, el) => this.#rewriteAttr($(el), 'src'));
  }

  #rewriteSrcsets() {
    const $ = this.#$;
    $('img[srcset], source[srcset]').each((_, el) => {
      const $el = $(el);
      const value = $el.attr('srcset');
      if (!value) return;
      const rewritten = value.split(',').map((part) => {
        const trimmed = part.trim();
        const sp = trimmed.split(/\s+/);
        const u = sp[0];
        const descriptor = sp.slice(1).join(' ');
        if (!u || u.startsWith('data:')) return trimmed;
        let abs;
        try { abs = new URL(u, this.#pageUrl).toString(); } catch { return trimmed; }
        const local = this.#assets.localFor(abs);
        if (!local) return trimmed;
        return descriptor ? `./${local} ${descriptor}` : `./${local}`;
      }).join(', ');
      $el.attr('srcset', rewritten);
    });
  }

  #rewriteInlineStyles() {
    const $ = this.#$;
    const css = new CssRewriter(this.#assets);
    $('style').each((_, el) => {
      const $el = $(el);
      const body = $el.html();
      if (!body) return;
      $el.text(css.rewrite(body, this.#pageUrl, './'));
    });
  }
}

module.exports = { HtmlRewriter };
