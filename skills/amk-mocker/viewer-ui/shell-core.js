'use strict';

/*
 * Mocker viewer shell.
 *
 * Architecture (post-refactor):
 *
 *   ┌──────────────────────┐
 *   │ state {mode,layers,  │   pure data, URL-synced
 *   │       vw,scale}      │
 *   └────────┬─────────────┘
 *            │  setMode / setViewport / setScale / toggleLayer
 *            ▼
 *   ┌──────────────────────┐
 *   │ renderAll()          │   rebuilds toolbar (idempotent)
 *   │  └─ renderStage()    │   builds .panel for each active layer,
 *   │       └─ new         │   each wrapped by a PanelController.
 *   │          PanelCtrl   │
 *   └────────┬─────────────┘
 *            │
 *   ┌────────▼─────────────┐    ┌──────────────────────┐
 *   │ PanelController      │    │ SyncManager          │
 *   │  - owns iframe+wrap  │◄──►│  - listens scroll on │
 *   │  - apply() is the    │    │    each controller   │
 *   │    SOLE writer of    │    │  - propagates ratios │
 *   │    geometry          │    │  - reattaches via    │
 *   │  - emits 'ready' on  │    │    refresh()         │
 *   │    iframe load       │    └──────────────────────┘
 *   └──────────────────────┘
 *
 * Geometry rules (single source of truth: PanelController.apply()):
 *   - apply() is idempotent. Called for: iframe load, frame ResizeObserver,
 *     state change (vw/scale). It re-reads state from the closure and
 *     writes iframe width/height/transform + scale-wrap width/height.
 *   - In 'auto' viewport: everything reset to native flow, no scaling.
 *   - In 'fixed' viewport: iframe is sized to (vw × contentHeight), the
 *     wrap is sized to (vw*scale × contentHeight*scale). contentHeight is
 *     read AFTER iframe load, when the inner document has reflowed to the
 *     target width.
 *   - apply() never reads scrollHeight before the iframe is ready: returns
 *     early. The 'ready' event triggers the first real apply.
 *
 * Sync rules (single source of truth: SyncManager):
 *   - One scroll listener per .panel-frame and one per iframe.contentWindow
 *     (same-origin only). Stored in a single Map keyed by controller.
 *   - propagate() uses scroll-ratios from the source; targets are scrolled
 *     proportionally. Re-entrancy guarded by a single flag.
 *   - refresh() called after any structural change (renderStage, panel
 *     ready, viewport/scale change). It detaches all, then reattaches if
 *     isOn. No dedup hacks — refresh is the only attach path.
 */

const MOCK_NAME = window.__MOCKER__.mockName;
const VALID_MODES = ['split', 'stacked', 'single', 'diff'];
const VALID_VW = new Set(['auto', '1920', '1440', '1280', '1024', '768', '375']);
const VALID_SCALE = new Set(['fit', '1', '0.75', '0.5', '0.33']);

// ── State ──────────────────────────────────────────

/** @type {{ mock: string, descriptor: object, layers: Array<{layer:string, change:object}> }|null} */
let meta = null;

/** @type {{ mode: string, layers: string[], vw: string, scale: string, page: string|null }} */
const state = { mode: 'split', layers: [], vw: 'auto', scale: 'fit', page: null };

/** The page HTML file the panels currently show (pageN.html), with fallback. */
function currentPageFile() {
    const pages = (meta && Array.isArray(meta.pages)) ? meta.pages : [];
    if (state.page && pages.some(p => p.file === state.page)) return state.page;
    return (pages[0] && pages[0].file) || 'page.html';
}

/** @type {PanelController[]} */
let controllers = [];

/** @type {SyncManager} */
let sync;

// ── URL <-> state ──────────────────────────────────

function readUrlState() {
    const u = new URL(window.location.href);
    const mode = u.searchParams.get('mode');
    const layersParam = u.searchParams.get('layers');
    const vw = u.searchParams.get('vw');
    const scale = u.searchParams.get('scale');
    const page = u.searchParams.get('page');
    const out = { mode: null, layers: null, vw: null, scale: null, page: null };
    if (mode && VALID_MODES.includes(mode)) out.mode = mode;
    if (layersParam) {
        const ls = layersParam.split(',').map(s => s.trim()).filter(Boolean);
        if (ls.length) out.layers = ls;
    }
    if (vw && VALID_VW.has(vw)) out.vw = vw;
    if (scale && VALID_SCALE.has(scale)) out.scale = scale;
    if (page && /^page\d*\.html$/.test(page)) out.page = page;
    return out;
}

function writeUrlState() {
    const u = new URL(window.location.href);
    u.searchParams.set('mode', state.mode);
    u.searchParams.set('layers', state.layers.join(','));
    u.searchParams.set('vw', state.vw);
    u.searchParams.set('scale', state.scale);
    if (state.page) u.searchParams.set('page', state.page);
    history.replaceState(null, '', u.toString());
}

function defaultLayers(allLayers) {
    if (allLayers.length <= 1) return allLayers.slice();
    const variants = allLayers.filter(l => l !== 'master');
    if (variants.length === 0) return ['master'];
    if (variants.length === 1) return ['master', variants[0]];
    return variants.slice(-2);
}

// Diff mode always compares exactly two layers. Given the current
// selection and the full layer list, decide which two to keep:
//   - ≥2 selected → take the last two (in allLayers order).
//   - 1 selected, a variant vN → also pick the previous layer
//     (vN-1, or master if vN is the first variant).
//   - 1 selected, master → also pick the next layer (v1).
//   - 0 selected → fall back to defaultLayers.
// Returns null when impossible (only master exists).
function pickDiffPair(currentLayers, allLayers) {
    if (allLayers.length < 2) return null;
    const ordered = allLayers.filter(l => currentLayers.includes(l));
    if (ordered.length >= 2) return ordered.slice(-2);
    if (ordered.length === 1) {
        const only = ordered[0];
        const idx = allLayers.indexOf(only);
        if (idx > 0) return [allLayers[idx - 1], only];
        return [only, allLayers[idx + 1]];
    }
    return defaultLayers(allLayers);
}

// ── Fetch meta ─────────────────────────────────────

async function loadMeta() {
    const r = await fetch(`/m/${encodeURIComponent(MOCK_NAME)}/meta.json`, { cache: 'no-store' });
    if (!r.ok) throw new Error(`meta.json HTTP ${r.status}`);
    return r.json();
}

// ── Lucide bootstrap ───────────────────────────────

function promoteIcons() {
    if (window.lucide && typeof window.lucide.createIcons === 'function') {
        try { window.lucide.createIcons(); } catch (e) { console.warn('lucide.createIcons failed', e); }
    }
}

// ── Toolbar render (pure derivations from `state`) ──

function setTitle() {
    const title = (meta.descriptor && meta.descriptor.slug) || meta.mock;
    document.title = `${title} · Mocker`;
    document.getElementById('title').textContent = title;
}

function renderInfoPopover() {
    const d = meta.descriptor || {};
    document.getElementById('info-title').textContent = d.slug || meta.mock;
    document.getElementById('info-intent').textContent = d.intent || '';
    const dl = document.getElementById('info-dl');
    dl.innerHTML = '';
    const rows = [
        ['Folder', meta.mock],
        ['Endpoint', d.endpoint || d.url || ''],
        ['Created', d.created_at || d.createdAt || ''],
    ];
    for (const [k, v] of rows) {
        if (!v) continue;
        const dt = document.createElement('dt'); dt.textContent = k;
        const dd = document.createElement('dd'); dd.textContent = v;
        dl.appendChild(dt); dl.appendChild(dd);
    }
}

function renderModeSwitch() {
    const allLayers = meta ? meta.layers.map(l => l.layer) : [];
    const canDiff = allLayers.length >= 2;
    document.querySelectorAll('#mode-switch button').forEach(b => {
        b.setAttribute('aria-pressed', b.dataset.mode === state.mode ? 'true' : 'false');
        if (b.dataset.mode === 'diff') {
            if (canDiff) {
                b.removeAttribute('disabled');
                b.removeAttribute('aria-disabled');
                b.title = 'Diff';
            } else {
                b.setAttribute('disabled', '');
                b.setAttribute('aria-disabled', 'true');
                b.title = 'Diff (needs at least one variant)';
            }
        }
    });
    document.body.dataset.stageMode = state.mode;
}

function renderViewportControls() {
    document.getElementById('vw-select').value = state.vw;
    document.getElementById('scale-select').value = state.scale;
}

// The page selector lists the project's pages (page1.html, …). Hidden for
// single-page mockups; the option label is the descriptor description, with
// the file name as fallback.
function renderPageSelector() {
    const control = document.getElementById('page-control');
    const select = document.getElementById('page-select');
    const pages = (meta && Array.isArray(meta.pages)) ? meta.pages : [];
    if (pages.length <= 1) {
        control.hidden = true;
        return;
    }
    control.hidden = false;
    const current = currentPageFile();
    select.innerHTML = '';
    for (const p of pages) {
        const opt = document.createElement('option');
        opt.value = p.file;
        opt.textContent = p.description || p.file;
        if (p.file === current) opt.selected = true;
        select.appendChild(opt);
    }
}

function renderLayerChips() {
    const host = document.getElementById('layer-chips');
    host.innerHTML = '';
    for (const { layer, change } of meta.layers) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = layer;
        btn.setAttribute('aria-pressed', state.layers.includes(layer) ? 'true' : 'false');
        const desc = layer === 'master'
            ? 'starting state'
            : (change && change.step_summary) || '';
        if (desc) btn.title = desc;
        btn.dataset.tipTitle = layer;
        btn.addEventListener('click', () => toggleLayer(layer));
        host.appendChild(btn);
    }
}
