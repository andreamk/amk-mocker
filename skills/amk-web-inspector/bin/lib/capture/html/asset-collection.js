'use strict';

/**
 * web-inspector — AssetCollection
 *
 * Owns every asset buffered from the page and the original-URL → local-path
 * map. Categorizes assets, derives collision-safe filenames, persists them to
 * the archive, and rewrites url(...) inside the captured CSS files.
 */

const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');

const { CssRewriter } = require('./css-rewriter');

class AssetCollection {
  // reqUrl -> { category, body, contentType, hash }
  #buffered = new Map();
  // absolute original URL -> local relative path ("css/app.css", …)
  #localByUrl = new Map();
  // collision tracking for filename derivation:
  //   "category/base" -> content hash that first claimed that exact filename.
  #usedNames = new Map();
  // content hash -> local relative path already written, so identical content
  // (even across different URLs / different capture passes) is stored once.
  #localByHash = new Map();
  // local CSS paths already url()-rewritten, so a deduped file (many URLs → one
  // path) or a multi-page re-run never rewrites the same file twice.
  #rewrittenCss = new Set();

  has(url) {
    return this.#buffered.has(url);
  }

  add(url, category, body, contentType) {
    const hash = crypto.createHash('md5').update(body).digest('hex');
    this.#buffered.set(url, { category, body, contentType, hash });
  }

  localFor(url) {
    return this.#localByUrl.get(url);
  }

  /**
   * Categorize an asset by Content-Type (preferred) or URL extension.
   * @returns {'css'|'img'|'js'|'fonts'|null} null means "skip".
   */
  static categorize(contentType, urlStr) {
    const ct = (contentType || '').toLowerCase();
    if (ct.includes('text/css')) return 'css';
    if (ct.startsWith('image/')) return 'img';
    if (ct.includes('javascript') || ct.includes('ecmascript')) return 'js';
    if (ct.includes('font/') || ct.includes('woff') || ct.includes('ttf') || ct.includes('otf')) return 'fonts';

    const ext = path.extname(new URL(urlStr).pathname).toLowerCase();
    if (ext === '.css') return 'css';
    if (['.png', '.jpg', '.jpeg', '.gif', '.svg', '.webp', '.ico', '.bmp', '.avif'].includes(ext)) return 'img';
    if (['.js', '.mjs', '.cjs'].includes(ext)) return 'js';
    if (['.woff', '.woff2', '.ttf', '.otf', '.eot'].includes(ext)) return 'fonts';
    return null;
  }

  /**
   * Derive a collision-safe local filename for an asset, keyed on its CONTENT
   * hash (not its URL). The natural name is the URL basename. When two assets
   * with the SAME basename carry DIFFERENT content, the later one gets a
   * content-hash suffix so they stay distinct (e.g. `style.min.css` from one
   * page vs `style.min.f266ce.css` from another). Assets with identical content
   * never reach here twice — persist() short-circuits them via #localByHash.
   */
  #filenameFor(urlStr, category, hash) {
    let base;
    try {
      const u = new URL(urlStr);
      base = path.basename(u.pathname) || 'asset';
    } catch {
      base = 'asset';
    }
    base = base.replace(/[^a-zA-Z0-9._-]/g, '_');
    if (!base || base === '.' || base === '..') base = 'asset';

    // Normalize the extension to the asset's category so the viewer serves the
    // right MIME type. WordPress and similar deliver CSS/JS through dynamic
    // endpoints whose URL ends in `.php` (e.g. load-styles.php) or carries no
    // extension at all; the bytes are CSS/JS — known from the Content-Type that
    // drove categorization — but a `.php` (or absent) filename makes the static
    // viewer send application/octet-stream, and the browser then refuses the
    // stylesheet/script. For the MIME-sensitive categories force the canonical
    // extension, appending it (not replacing) so the source name survives and
    // `load-styles.php` can't collide with a real `load-styles.css`. Fonts and
    // images aren't MIME-checked by browsers, so they keep the old behaviour.
    const forcedExt = { css: '.css', js: '.js' };
    const want = forcedExt[category];
    if (want) {
      if (path.extname(base).toLowerCase() !== want) base += want;
    } else if (!path.extname(base)) {
      const defaults = { img: '.bin', fonts: '.bin' };
      base += defaults[category] || '';
    }

    const key = `${category}/${base}`;
    if (!this.#usedNames.has(key)) {
      this.#usedNames.set(key, hash);
      return base;
    }
    // Same basename already claimed by identical content → reuse the name.
    if (this.#usedNames.get(key) === hash) return base;

    // Same basename, different content → suffix with the content hash.
    const ext = path.extname(base);
    const stem = base.slice(0, base.length - ext.length);
    const unique = `${stem}.${hash.slice(0, 6)}${ext}`;
    this.#usedNames.set(`${category}/${unique}`, hash);
    return unique;
  }

  /**
   * Write every buffered asset under `outAbs` and build the URL → local map.
   * Deduplicates by content hash: identical bytes are written once and every
   * URL that produced them points at the same local file — so capturing several
   * pages into one archive collapses their shared assets (and a re-run that adds
   * a new page reuses what earlier pages already wrote).
   */
  persist(outAbs) {
    for (const [reqUrl, { category, body, hash }] of this.#buffered) {
      if (this.#localByUrl.has(reqUrl)) continue; // already persisted (earlier page)
      const existing = this.#localByHash.get(hash);
      if (existing) {
        this.#localByUrl.set(reqUrl, existing);
        continue;
      }
      const filename = this.#filenameFor(reqUrl, category, hash);
      const localPath = `${category}/${filename}`;
      fs.writeFileSync(path.join(outAbs, localPath), body);
      this.#localByUrl.set(reqUrl, localPath);
      this.#localByHash.set(hash, localPath);
    }
  }

  /**
   * After persist(): rewrite url(...) inside every captured CSS file and
   * prettify it, so variants can read the master CSS cleanly.
   */
  rewriteCssFiles(outAbs, beautify) {
    const css = new CssRewriter(this);
    for (const [reqUrl, { category }] of this.#buffered) {
      if (category !== 'css') continue;
      const localPath = this.#localByUrl.get(reqUrl);
      if (this.#rewrittenCss.has(localPath)) continue; // deduped or already done
      this.#rewrittenCss.add(localPath);
      const filePath = path.join(outAbs, localPath);
      const bodyStr = fs.readFileSync(filePath, 'utf8');
      const rewritten = css.rewrite(bodyStr, reqUrl, '../');
      const prettified = beautify.css(rewritten, { indent_size: 2 });
      fs.writeFileSync(filePath, prettified);
    }
  }
}

module.exports = { AssetCollection };
