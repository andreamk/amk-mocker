'use strict';

/**
 * mocker — Mockup
 *
 * The domain object for one mockup folder and its layered variant stack:
 * resolve(), listVariants(), createNext(), info(), fork().
 *
 * Variant model: each `vN/` is a complete snapshot of the diff from master and
 * always holds the shared override files (`css/overrides.css`, `js/overrides.js`)
 * plus one HTML file per project page (`page1.html`, `page2.html`, …, carried
 * forward from the lineage). The CSS/JS overrides are SHARED across all pages —
 * a cross-page refactor is a single edit. Assets (`img/`, `fonts/`) are not
 * carried forward and resolve top-down. Throws typed errors for the command to
 * translate.
 */

const fs = require('node:fs');
const path = require('node:path');

const { UsageError, MockerError, EXIT } = require('../cli/exit-codes');

// Shared override text files, always carried forward (one set per variant).
const OVERRIDE_TYPES = ['css/overrides.css', 'js/overrides.js'];
const EMPTY_CHANGE = { step_summary: '', created_at: '', changes: [] };

/** Page HTML files (page1.html, page2.html, …) present in a directory, sorted. */
function listPageFiles(dirAbs) {
  let names;
  try {
    names = fs.readdirSync(dirAbs);
  } catch {
    return [];
  }
  return names
    .filter((n) => /^page\d+\.html$/.test(n))
    .sort((a, b) => parseInt(a.match(/\d+/)[0], 10) - parseInt(b.match(/\d+/)[0], 10));
}

class Mockup {
  #dir;

  /** @param {string} mockFolderAbs Absolute path of the mockup folder. */
  constructor(mockFolderAbs) {
    this.#dir = path.resolve(mockFolderAbs);
  }

  static validFolderName(name) {
    return /^[A-Za-z0-9._-]+$/.test(name) && name !== '.' && name !== '..';
  }

  static hasDescriptor(dir) {
    return fs.statSync(path.join(dir, 'descriptor.json'), { throwIfNoEntry: false })?.isFile() ?? false;
  }

  static async listFolders(root) {
    const entries = await fs.promises.readdir(root, { withFileTypes: true });
    return entries
      .filter(entry => entry.isDirectory() && Mockup.validFolderName(entry.name) && Mockup.hasDescriptor(path.join(root, entry.name)))
      .map(entry => entry.name)
      .sort((a, b) => b.localeCompare(a));
  }

  static async inspectFolder(folder, rootOnly = false) {
    const dir = path.resolve(folder);
    const stat = fs.statSync(dir, { throwIfNoEntry: false });
    if (!stat) return { kind: 'missing', mockups_root: dir };
    if (!stat.isDirectory()) throw new UsageError(`Expected a folder: ${dir}`);
    if (Mockup.hasDescriptor(dir)) {
      if (rootOnly) return { kind: 'root', mockups_root: path.dirname(dir) };
      if (!Mockup.validFolderName(path.basename(dir))) {
        throw new UsageError('Use only letters A-Z, digits, dots, underscores and hyphens in the mockup folder name.');
      }
      return { kind: 'mockup', mockups_root: path.dirname(dir), mockup_dir: dir, folder: path.basename(dir) };
    }
    if (rootOnly) return { kind: 'root', mockups_root: dir };
    return { kind: 'root', mockups_root: dir, folders: await Mockup.listFolders(dir) };
  }

  static get textTypes() {
    return OVERRIDE_TYPES;
  }

  get dir() {
    return this.#dir;
  }

  /**
   * The project's page HTML files (page1.html, …), discovered from master.
   * @returns {string[]} e.g. ['page1.html', 'page2.html']; [] if none.
   */
  pageFiles() {
    return listPageFiles(path.join(this.#dir, 'master'));
  }

  #requireMockup() {
    if (!Mockup.hasDescriptor(this.#dir)) {
      throw new UsageError(`Not a mockup folder (no descriptor.json): ${this.#dir}`);
    }
  }

  // --- resolution -----------------------------------------------------------

  /**
   * Resolve a relative path top-down from `layer`.
   *   - 'master' → only <dir>/master/<relPath>.
   *   - 'vN'     → vN, v(N-1), …, v1, then master. First existing wins.
   *   - Defensive: reject relPath containing '..'.
   * @returns {string|null} absolute resolved path or null.
   */
  resolve(layer, relPath) {
    if (path.isAbsolute(relPath) || relPath.split(/[\\/]/).includes('..')) return null;

    if (layer === 'master') {
      const p = path.join(this.#dir, 'master', relPath);
      return fs.existsSync(p) ? p : null;
    }

    const m = layer.match(/^v(\d+)$/);
    if (!m) return null;
    const top = parseInt(m[1], 10);

    for (let i = top; i >= 1; i--) {
      const p = path.join(this.#dir, 'v' + i, relPath);
      if (fs.existsSync(p)) return p;
    }
    const masterPath = path.join(this.#dir, 'master', relPath);
    return fs.existsSync(masterPath) ? masterPath : null;
  }

  /** @returns {{ variants: string[], top: string }} */
  listVariants() {
    let entries;
    try {
      entries = fs.readdirSync(this.#dir, { withFileTypes: true });
    } catch {
      entries = [];
    }
    const variants = entries
      .filter((e) => e.isDirectory() && /^v\d+$/.test(e.name))
      .map((e) => parseInt(e.name.slice(1), 10))
      .sort((a, b) => a - b)
      .map((n) => 'v' + n);
    const top = variants.length ? variants[variants.length - 1] : 'master';
    return { variants, top };
  }

  // --- scaffold next variant ------------------------------------------------

  /** @returns {{ variant, path, files, changeSeededFrom }} */
  createNext() {
    this.#requireMockup();

    return this.#scaffoldNext();
  }

  #scaffoldNext() {
    const { top } = this.listVariants();
    const nextN = top === 'master' ? 1 : parseInt(top.slice(1), 10) + 1;
    const variant = 'v' + nextN;
    const variantAbs = path.join(this.#dir, variant);

    if (fs.existsSync(variantAbs)) {
      throw new MockerError(`Variant folder already exists: ${variantAbs}`, EXIT.ALREADY_EXISTS);
    }
    fs.mkdirSync(variantAbs);

    // Carry forward: the shared override files + one HTML file per project page.
    const pageFiles = this.pageFiles();
    const textTypes = [...OVERRIDE_TYPES, ...pageFiles];

    const files = [];
    for (const relPath of textTypes) {
      const dest = path.join(variantAbs, relPath);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      const source = this.resolve(top, relPath);
      if (source) fs.copyFileSync(source, dest);
      else fs.writeFileSync(dest, '');
      files.push(relPath);
    }

    let changeSeededFrom = null;
    const topChange = top === 'master' ? null : path.join(this.#dir, top, 'change.json');
    const destChange = path.join(variantAbs, 'change.json');
    if (topChange && fs.existsSync(topChange)) {
      fs.copyFileSync(topChange, destChange);
      changeSeededFrom = top;
    } else {
      fs.writeFileSync(destChange, JSON.stringify(EMPTY_CHANGE, null, 2) + '\n');
    }
    files.push('change.json');

    return { variant, path: variantAbs, files, changeSeededFrom };
  }

  // --- snapshot -------------------------------------------------------------

  /** @param {string|null} viewerUrl @returns {object} */
  info(viewerUrl = null) {
    this.#requireMockup();

    const folder = path.basename(this.#dir);
    const { top } = this.listVariants();
    const base = viewerUrl ? viewerUrl.replace(/\/+$/, '') : null;
    const viewUrl = (layer) => (base ? `${base}/m/${folder}/view/${layer}/` : null);

    return {
      folder,
      project: this.#dir,
      master: { path: path.join(this.#dir, 'master'), url: viewUrl('master') },
      top: { variant: top, path: path.join(this.#dir, top), url: viewUrl(top) },
      viewer: base ? `${base}/m/${folder}/` : null,
    };
  }

  // --- fork -----------------------------------------------------------------

  /**
   * Fork `sourceVariant` of this mockup into a new mockup at `destDir`.
   * @param {string} sourceVariant 'master' or 'vN'
   * @param {string} destDir
   * @param {{ cheerio: object }} deps
   * @returns {{ dest, sourceVariant, v1Files, assets }}
   */
  fork(sourceVariant, destDir, deps) {
    const destMock = path.resolve(destDir);

    const srcMaster = path.join(this.#dir, 'master');
    if (!fs.existsSync(srcMaster)) {
      throw new UsageError(`Source master not found: ${srcMaster}`);
    }
    if (sourceVariant !== 'master' && !fs.existsSync(path.join(this.#dir, sourceVariant))) {
      throw new UsageError(`Source variant not found: ${path.join(this.#dir, sourceVariant)}`);
    }

    const destMaster = path.join(destMock, 'master');
    const destV1 = path.join(destMock, 'v1');
    if (fs.existsSync(destMaster) || fs.existsSync(destV1)) {
      throw new MockerError(`Destination already has master/ or v1/: ${destMock}`, EXIT.ALREADY_EXISTS);
    }
    fs.mkdirSync(destMock, { recursive: true });

    // 1. Copy master verbatim (page.png included).
    fs.cpSync(srcMaster, destMaster, { recursive: true });
    if (sourceVariant === 'master') {
      const { files } = new Mockup(destMock).#scaffoldNext();
      return { dest: destMock, sourceVariant, v1Files: files, assets: [] };
    }

    fs.mkdirSync(destV1);
    const v1Files = [];

    // 2. Resolve text files at the source variant; copy into v1; gather refs.
    //    Text files = the shared overrides + every project page HTML.
    const referenced = new Set();
    const textTypes = [...OVERRIDE_TYPES, ...listPageFiles(srcMaster)];
    for (const relPath of textTypes) {
      const resolved = this.resolve(sourceVariant, relPath);
      if (!resolved) continue;
      const dest = path.join(destV1, relPath);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.copyFileSync(resolved, dest);
      v1Files.push(relPath);

      const body = fs.readFileSync(resolved, 'utf8');
      if (/^page\d+\.html$/.test(relPath)) Mockup.#assetsFromHtml(body, deps.cheerio).forEach((r) => referenced.add(r));
      else if (relPath.endsWith('.css')) Mockup.#assetsFromCss(body).forEach((r) => referenced.add(r));
    }

    // 3. Copy only referenced assets, resolved top-down.
    const assets = [];
    for (const relPath of referenced) {
      const resolved = this.resolve(sourceVariant, relPath);
      if (!resolved) continue; // referenced but absent — leave the dangling ref as-is
      const dest = path.join(destV1, relPath);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.copyFileSync(resolved, dest);
      assets.push(relPath);
    }

    // 4. Copy the resolved change.json.
    const srcChange = this.resolve(sourceVariant, 'change.json');
    if (srcChange) {
      fs.copyFileSync(srcChange, path.join(destV1, 'change.json'));
    } else {
      fs.writeFileSync(path.join(destV1, 'change.json'), JSON.stringify(EMPTY_CHANGE, null, 2) + '\n');
    }
    v1Files.push('change.json');

    return { dest: destMock, sourceVariant, v1Files, assets: assets.sort() };
  }

  /** Collect local asset paths (img/…, fonts/…) referenced by an HTML string. */
  static #assetsFromHtml(html, cheerio) {
    const $ = cheerio.load(html, { decodeEntities: false });
    const refs = new Set();
    const add = (v) => {
      if (!v) return;
      const clean = v.trim().replace(/^\.\//, '');
      if (/^(img|fonts)\//.test(clean)) refs.add(clean);
    };
    $('img[src]').each((_, el) => add($(el).attr('src')));
    $('link[href]').each((_, el) => add($(el).attr('href')));
    $('img[srcset], source[srcset]').each((_, el) => {
      const v = $(el).attr('srcset');
      if (!v) return;
      for (const part of v.split(',')) add(part.trim().split(/\s+/)[0]);
    });
    $('style').each((_, el) => Mockup.#assetsFromCss($(el).html() || '').forEach((r) => refs.add(r)));
    return refs;
  }

  /** Collect local asset paths referenced by url(...) in a CSS string. */
  static #assetsFromCss(css) {
    const refs = new Set();
    const re = /url\(\s*(['"]?)([^'")]+)\1\s*\)/g;
    let m;
    while ((m = re.exec(css)) !== null) {
      const raw = m[2];
      if (raw.startsWith('data:') || raw.startsWith('#')) continue;
      const clean = raw.trim().replace(/^(\.\.\/|\.\/)/, '');
      if (/^(img|fonts)\//.test(clean)) refs.add(clean);
    }
    return refs;
  }
}

module.exports = { Mockup, OVERRIDE_TYPES, listPageFiles };
