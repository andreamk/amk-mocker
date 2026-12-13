'use strict';

/**
 * mocker — ViewerServer
 *
 * HTTP server for a mockups directory: a global index, a per-mockup shell,
 * meta.json, and layer-aware file resolution with CSS/JS override injection.
 * Top-down file resolution is delegated to Mockup.
 *
 * Long-running: start() listens on a random localhost port and prints
 * one JSON startup object on stdout.
 */

const http = require('node:http');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');

const { Mockup, listPageFiles } = require('../mockups/mockup');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.txt': 'text/plain; charset=utf-8',
};

const PAGE_STYLE = `
* { box-sizing: border-box; }
body { font: 15px/1.5 system-ui, -apple-system, Segoe UI, sans-serif; margin: 0; padding: 32px; background: #faf7f4; color: #1a0f0a; }
h1 { margin: 0 0 8px; font-size: 22px; }
.muted { color: #6b5b50; font-size: 13px; }
.list { display: flex; flex-direction: column; gap: 10px; margin-top: 24px; max-width: 720px; }
a.btn {
    display: block; padding: 14px 18px; text-decoration: none; color: inherit;
    background: #fff; border: 1px solid #e8ddd2; border-radius: 8px;
    transition: border-color .12s, transform .06s;
}
a.btn:hover { border-color: #fe4715; }
a.btn:active { transform: translateY(1px); }
.btn .label { font-weight: 600; font-size: 16px; }
.btn .label .tag { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; color: #fe4715; }
.btn .sub { color: #6b5b50; font-size: 13px; margin-top: 4px; }
.empty { color: #6b5b50; font-style: italic; }
`;

class ViewerServer {
  #mockupsDir;
  #uiDir;
  #skillDir;
  #server = null;

  /** @param {string} mockupsDir absolute path to the mockups directory */
  constructor(mockupsDir) {
    this.#mockupsDir = path.resolve(mockupsDir);
    // Static viewer-ui assets live next to bin/, in ../../viewer-ui/.
    this.#uiDir = path.resolve(__dirname, '..', '..', '..', 'viewer-ui');
    this.#skillDir = path.resolve(__dirname, '..', '..', '..');
  }

  /** Start listening on a random localhost port and print one JSON result. */
  start() {
    this.#server = http.createServer((req, res) => {
      this.#handle(req, res).catch((err) => {
        console.error('handler error', err);
        try { this.#sendText(res, 'Internal error', 500); } catch {}
      });
    });
    this.#server.listen(0, '127.0.0.1', () => {
      const port = this.#server.address().port;
      process.stdout.write(JSON.stringify({
        command: 'viewer-start',
        port,
        url: `http://localhost:${port}/`,
      }) + '\n');
    });
    this.#server.on('error', (err) => {
      console.error('server error', err);
      process.exit(1);
    });
  }

  // --- filesystem -----------------------------------------------------------

  async #listMockups() {
    try {
      return await Mockup.listFolders(this.#mockupsDir);
    } catch {
      return [];
    }
  }

  async #listLayers(mockFolderAbs) {
    let entries;
    try {
      entries = await fsp.readdir(mockFolderAbs, { withFileTypes: true });
    } catch {
      return [];
    }
    const layers = [];
    let hasMaster = false;
    const variants = [];
    for (const e of entries) {
      if (!e.isDirectory()) continue;
      if (e.name === 'master') hasMaster = true;
      else if (/^v\d+$/.test(e.name)) variants.push(e.name);
    }
    if (hasMaster) layers.push('master');
    variants.sort((a, b) => parseInt(a.slice(1), 10) - parseInt(b.slice(1), 10));
    return [...layers, ...variants];
  }

  async #readChangeJson(mockFolderAbs, layer) {
    if (layer === 'master') return null;
    try {
      return JSON.parse(await fsp.readFile(path.join(mockFolderAbs, layer, 'change.json'), 'utf8'));
    } catch {
      return null;
    }
  }

  /**
   * The project's pages for the page selector: each HTML file present in master
   * (page1.html, …) paired with its descriptor entry (url + description) by
   * position. Falls back to legacy single-page 'page.html'. Returns [] if none.
   */
  #listPages(mockFolderAbs, descriptor) {
    let files = listPageFiles(path.join(mockFolderAbs, 'master'));
    if (files.length === 0) {
      // Legacy single-page mockup.
      if (fs.existsSync(path.join(mockFolderAbs, 'master', 'page.html'))) files = ['page.html'];
      else return [];
    }
    const declared = Array.isArray(descriptor && descriptor.pages) ? descriptor.pages : [];
    return files.map((file, i) => {
      const d = declared[i] || {};
      return {
        file,
        index: i + 1,
        url: typeof d.url === 'string' ? d.url : null,
        description: typeof d.description === 'string' ? d.description : null,
      };
    });
  }

  async #readDescriptor(mockFolderAbs) {
    try {
      return JSON.parse(await fsp.readFile(path.join(mockFolderAbs, 'descriptor.json'), 'utf8'));
    } catch {
      return null;
    }
  }

  // --- override injection ---------------------------------------------------

  #overrideLayerIfNonEmpty(mockFolderAbs, layer, subdir, filename) {
    if (layer === 'master') return null;
    const p = path.join(mockFolderAbs, layer, subdir, filename);
    try {
      if (fs.statSync(p).size > 0) return layer;
    } catch {}
    return null;
  }

  #injectOverrides(html, mockFolderName, layer, cssOverrideLayer, jsOverrideLayer) {
    const tags = [];
    if (cssOverrideLayer) {
      tags.push(`    <link rel="stylesheet" href="/m/${mockFolderName}/view/${layer}/_overrides/${cssOverrideLayer}.css">`);
    }
    if (jsOverrideLayer) {
      tags.push(`    <script src="/m/${mockFolderName}/view/${layer}/_overrides/${jsOverrideLayer}.js" defer></script>`);
    }
    if (tags.length === 0) return html;
    const block = `\n${tags.join('\n')}\n`;
    return html.includes('</head>') ? html.replace('</head>', block + '</head>') : html + block;
  }

  // --- rendering ------------------------------------------------------------

  static #escapeHtml(s) {
    return String(s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  static #escapeJsString(s) {
    return String(s)
      .replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n').replace(/</g, '\\u003c');
  }

  static #pageShell(title, body) {
    const esc = ViewerServer.#escapeHtml;
    return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${PAGE_STYLE}</style></head><body>${body}</body></html>`;
  }

  #renderGlobalIndex(mocks) {
    const esc = ViewerServer.#escapeHtml;
    const body = mocks.length === 0
      ? `<h1>Mocker viewer</h1><p class="muted">${esc(this.#mockupsDir)}</p><p class="empty">No mockups found.</p>`
      : `<h1>Mocker viewer</h1>
           <p class="muted">${esc(this.#mockupsDir)}</p>
           <div class="list">
             ${mocks.map((m) => `<a class="btn" href="/m/${encodeURIComponent(m)}/"><div class="label">${esc(m)}</div></a>`).join('\n')}
           </div>`;
    return ViewerServer.#pageShell('Mocker viewer', body);
  }

  async #renderMockupShell(mockFolderName) {
    const raw = await fsp.readFile(path.join(this.#uiDir, 'shell.html'), 'utf8');
    return raw.replace(/__MOCK_NAME__/g, ViewerServer.#escapeJsString(mockFolderName));
  }

  // --- response helpers -----------------------------------------------------

  #send(res, status, body, headers = {}) {
    res.writeHead(status, { 'Cache-Control': 'no-store', ...headers });
    res.end(body);
  }

  #sendHtml(res, html, status = 200) {
    this.#send(res, status, html, { 'Content-Type': 'text/html; charset=utf-8' });
  }

  #sendText(res, text, status = 200) {
    this.#send(res, status, text, { 'Content-Type': 'text/plain; charset=utf-8' });
  }

  async #sendFile(res, absPath) {
    const ext = path.extname(absPath);
    try {
      const stat = await fsp.stat(absPath);
      res.writeHead(200, {
        'Content-Type': MIME[ext.toLowerCase()] || 'application/octet-stream',
        'Content-Length': stat.size,
        'Cache-Control': 'no-store',
      });
      fs.createReadStream(absPath).pipe(res);
    } catch {
      this.#sendText(res, 'Not found', 404);
    }
  }

  static #safeDecode(s) {
    try { return decodeURIComponent(s); } catch { return s; }
  }

  // --- request handler ------------------------------------------------------

  async #handle(req, res) {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const parts = url.pathname.split('/').filter(Boolean);

    // GET /  → global index
    if (parts.length === 0) {
      return this.#sendHtml(res, this.#renderGlobalIndex(await this.#listMockups()));
    }

    // GET /_viewer/<file>  → static shell assets
    if (parts[0] === '_viewer' && parts.length === 2) {
      const fname = ViewerServer.#safeDecode(parts[1]);
      if (!/^[a-zA-Z0-9._-]+$/.test(fname)) return this.#sendText(res, 'Bad asset', 400);
      const ext = path.extname(fname).toLowerCase();
      if (!new Set(['.html', '.css', '.js']).has(ext)) return this.#sendText(res, 'Bad asset', 400);
      // lucide is served from the skill's pinned npm dependency (no CDN):
      // if it is missing the shell degrades gracefully to text-only icons.
      const abs = fname === 'lucide.min.js'
        ? path.join(this.#skillDir, 'node_modules', 'lucide', 'dist', 'umd', 'lucide.min.js')
        : path.join(this.#uiDir, fname);
      if (!fs.existsSync(abs)) return this.#sendText(res, 'Not found', 404);
      return this.#sendFile(res, abs);
    }

    // /m/<mock>/...
    if (parts[0] === 'm' && parts.length >= 2) {
      const mockName = ViewerServer.#safeDecode(parts[1]);
      if (!Mockup.validFolderName(mockName)) {
        return this.#sendText(res, 'Invalid mockup name', 400);
      }
      const mockFolder = path.join(this.#mockupsDir, mockName);
      if (!Mockup.hasDescriptor(mockFolder)) {
        return this.#sendText(res, `Mockup not found: ${mockName}`, 404);
      }

      // GET /m/<mock>/  → wrapper shell
      if (parts.length === 2) {
        try {
          return this.#sendHtml(res, await this.#renderMockupShell(mockName));
        } catch (e) {
          console.error('shell render error', e);
          return this.#sendText(res, 'Shell unavailable', 500);
        }
      }

      // GET /m/<mock>/meta.json
      if (parts.length === 3 && parts[2] === 'meta.json') {
        const layers = await this.#listLayers(mockFolder);
        const layerEntries = [];
        for (const layer of layers) {
          layerEntries.push({ layer, change: await this.#readChangeJson(mockFolder, layer) });
        }
        const descriptor = await this.#readDescriptor(mockFolder);
        const pages = this.#listPages(mockFolder, descriptor);
        const body = JSON.stringify({ mock: mockName, descriptor, pages, layers: layerEntries });
        return this.#send(res, 200, body, { 'Content-Type': 'application/json; charset=utf-8' });
      }

      // /m/<mock>/view/<layer>/...
      if (parts[2] === 'view' && parts.length >= 4) {
        const layer = ViewerServer.#safeDecode(parts[3]);
        const restParts = parts.slice(4).map(ViewerServer.#safeDecode);

        if (!/^(master|v\d+)$/.test(layer)) return this.#sendText(res, `Invalid layer: ${layer}`, 400);

        const layerPath = path.join(mockFolder, layer);
        if (!fs.existsSync(layerPath)) return this.#sendText(res, `Layer not found: ${layer}`, 404);

        // /view/<layer>/_overrides/v<N>.css | v<N>.js
        if (restParts[0] === '_overrides' && restParts.length === 2) {
          const m = restParts[1].match(/^(v\d+)\.(css|js)$/);
          if (!m) return this.#sendText(res, 'Bad override path', 400);
          const subdir = m[2] === 'css' ? 'css' : 'js';
          const filename = m[2] === 'css' ? 'overrides.css' : 'overrides.js';
          return this.#sendFile(res, path.join(mockFolder, m[1], subdir, filename));
        }

        // Default page = the project's first page (page1.html), falling back to
        // legacy single-page 'page.html'. Explicit /view/<layer>/pageN.html
        // serves that page; overrides are injected for any project page.
        let relPath = restParts.join('/');
        if (!relPath) {
          const pages = listPageFiles(path.join(mockFolder, 'master'));
          relPath = pages[0] || 'page.html';
        }
        if (relPath.includes('..')) return this.#sendText(res, 'Forbidden', 403);

        const resolved = new Mockup(mockFolder).resolve(layer, relPath);
        if (!resolved) return this.#sendText(res, `Not found: ${relPath}`, 404);

        // A project page (page1.html, …) or legacy page.html: inject CSS/JS overrides
        const isPage = /^page(\d+)?\.html$/.test(path.basename(relPath));
        if (isPage && resolved.endsWith('.html')) {
          let html;
          try {
            html = await fsp.readFile(resolved, 'utf8');
          } catch {
            return this.#sendText(res, 'Read error', 500);
          }
          const cssOverrideLayer = this.#overrideLayerIfNonEmpty(mockFolder, layer, 'css', 'overrides.css');
          const jsOverrideLayer = this.#overrideLayerIfNonEmpty(mockFolder, layer, 'js', 'overrides.js');
          return this.#sendHtml(res, this.#injectOverrides(html, mockName, layer, cssOverrideLayer, jsOverrideLayer));
        }

        return this.#sendFile(res, resolved);
      }
    }

    this.#sendText(res, 'Not found', 404);
  }
}

module.exports = { ViewerServer };
