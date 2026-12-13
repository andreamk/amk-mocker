'use strict';

function buildFrames() {
    const stage = document.getElementById('stage');
    stage.className = 'stage mode-' + state.mode;

    for (const c of controllers) c.destroy();
    controllers = [];
    sync.detachAll();
    stage.innerHTML = '';

    if (state.layers.length === 0) {
        const p = document.createElement('div');
        p.className = 'empty';
        p.textContent = 'Select at least one layer above.';
        stage.appendChild(p);
        return;
    }

    if (state.mode === 'diff') {
        // Three columns: old | diff | new. state.layers is guaranteed
        // to hold exactly two entries (enforced by setMode/pickDiffPair).
        const [oldLayer, newLayer] = state.layers;
        const oldCtrl = new PanelController(oldLayer);
        const diffCtrl = new DiffPanelController(oldLayer, newLayer);
        const newCtrl = new PanelController(newLayer);
        for (const c of [oldCtrl, diffCtrl, newCtrl]) {
            controllers.push(c);
            stage.appendChild(c.panel);
        }
        return;
    }

    const layers = state.mode === 'single' ? state.layers.slice(0, 1) : state.layers;
    for (const layer of layers) {
        const ctrl = new PanelController(layer);
        controllers.push(ctrl);
        stage.appendChild(ctrl.panel);
    }
}

function recalcFramesSize() {
    for (const c of controllers) c.apply();
    sync.refresh();
    requestAnimationFrame(() => {
        for (const c of controllers) c.apply();
    });
}

// ── Layer rail overflow + arrows ───────────────────

/** @type {ResizeObserver|null} */
let railRO = null;

function updateRailOverflow() {
    const rail = document.getElementById('layer-rail');
    const chips = document.getElementById('layer-chips');
    if (!rail || !chips) return;
    rail.dataset.overflow = chips.scrollWidth > chips.clientWidth + 1 ? 'true' : 'false';
}

function wireRailArrows() {
    const chips = document.getElementById('layer-chips');
    document.querySelector('.rail-arrow.prev').addEventListener('click', () => {
        chips.scrollBy({ left: -160, behavior: 'smooth' });
    });
    document.querySelector('.rail-arrow.next').addEventListener('click', () => {
        chips.scrollBy({ left: 160, behavior: 'smooth' });
    });
}

function centerActiveChip() {
    const chips = document.getElementById('layer-chips');
    const active = chips.querySelector('button[aria-pressed="true"]');
    if (!active) return;
    const target = active.offsetLeft - chips.clientWidth / 2 + active.clientWidth / 2;
    chips.scrollTo({ left: Math.max(0, target), behavior: 'auto' });
}

function observeRail() {
    if (railRO) return;
    const chips = document.getElementById('layer-chips');
    railRO = new ResizeObserver(updateRailOverflow);
    railRO.observe(chips);
}

// ── Info popover ───────────────────────────────────

function wireInfoPopover() {
    const btn = document.getElementById('info-btn');
    const pop = document.getElementById('info-popover');
    const open = () => { pop.dataset.open = 'true'; btn.setAttribute('aria-expanded', 'true'); };
    const close = () => { pop.dataset.open = 'false'; btn.setAttribute('aria-expanded', 'false'); };
    btn.addEventListener('click', e => {
        e.stopPropagation();
        (pop.dataset.open === 'true') ? close() : open();
    });
    document.addEventListener('click', e => {
        if (pop.dataset.open !== 'true') return;
        if (pop.contains(e.target) || btn.contains(e.target)) return;
        close();
    });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
}

// ── Tooltip engine ─────────────────────────────────

const TIP_SELECTORS = [
    '#layer-chips button',
    '.mode-switch button',
    '.control select',
    '.info-btn',
    '.panel-info',
    '.rail-arrow',
    '.back',
    '.panel-head a.open',
    '.sync-handle',
];

/** @type {HTMLElement|null} */
let tipEl = null;
/** @type {number|null} */
let tipHideTimer = null;

function ensureTipEl() {
    if (tipEl) return tipEl;
    tipEl = document.createElement('div');
    tipEl.className = 'mck-tip';
    tipEl.dataset.open = 'false';
    const title = document.createElement('div'); title.className = 'tip-title';
    const body = document.createElement('div'); body.className = 'tip-body';
    tipEl.appendChild(title); tipEl.appendChild(body);
    document.body.appendChild(tipEl);
    return tipEl;
}

function migrateTitlesToDataTip(root = document) {
    root.querySelectorAll('.control[title]').forEach(label => {
        const sel = label.querySelector('select');
        if (sel && !sel.dataset.tip) sel.dataset.tip = label.getAttribute('title');
        label.removeAttribute('title');
    });
    for (const sel of TIP_SELECTORS) {
        root.querySelectorAll(sel).forEach(el => {
            const t = el.getAttribute('title');
            if (t) { el.dataset.tip = t; el.removeAttribute('title'); }
            if (el.matches && el.matches('#layer-chips button')) {
                el.dataset.tipTitle = el.textContent || '';
            }
        });
    }
}

function showTip(target) {
    const tip = ensureTipEl();
    if (tipHideTimer) { clearTimeout(tipHideTimer); tipHideTimer = null; }
    const titleStr = target.dataset.tipTitle || '';
    const bodyStr = target.dataset.tip || '';
    if (!bodyStr && !titleStr) return;

    tip.querySelector('.tip-title').textContent = titleStr;
    tip.querySelector('.tip-title').style.display = titleStr ? '' : 'none';
    tip.querySelector('.tip-body').textContent = bodyStr;

    tip.style.left = '-9999px';
    tip.style.top = '-9999px';
    tip.dataset.open = 'true';

    const r = target.getBoundingClientRect();
    const tipR = tip.getBoundingClientRect();
    const gap = 8, margin = 6;
    const vw = window.innerWidth, vh = window.innerHeight;

    let side = 'bottom';
    let top = r.bottom + gap;
    if (top + tipR.height > vh - margin) { side = 'top'; top = r.top - gap - tipR.height; }

    let left = r.left + r.width / 2 - tipR.width / 2;
    left = Math.max(margin, Math.min(left, vw - tipR.width - margin));

    const arrowX = (r.left + r.width / 2) - left;
    tip.style.setProperty('--arrow-x', arrowX + 'px');
    tip.dataset.side = side;
    tip.style.left = left + 'px';
    tip.style.top = top + 'px';
}

function hideTip(immediate = false) {
    const tip = tipEl;
    if (!tip) return;
    if (immediate) { tip.dataset.open = 'false'; return; }
    if (tipHideTimer) clearTimeout(tipHideTimer);
    tipHideTimer = setTimeout(() => {
        tip.dataset.open = 'false';
        tipHideTimer = null;
    }, 60);
}

function wireTooltipEngine() {
    ensureTipEl();
    document.addEventListener('mouseover', e => {
        const t = e.target.closest('[data-tip]'); if (t) showTip(t);
    });
    document.addEventListener('mouseout', e => {
        const t = e.target.closest('[data-tip]'); if (!t) return;
        if (e.relatedTarget && t.contains(e.relatedTarget)) return;
        hideTip(false);
    });
    document.addEventListener('focusin', e => {
        const t = e.target.closest && e.target.closest('[data-tip]'); if (t) showTip(t);
    });
    document.addEventListener('focusout', e => {
        const t = e.target.closest && e.target.closest('[data-tip]'); if (t) hideTip(false);
    });
    document.addEventListener('scroll', () => hideTip(true), { capture: true });
}

// ── Aggregate render ───────────────────────────────

function renderAll() {
    renderModeSwitch();
    renderViewportControls();
    renderPageSelector();
    renderLayerChips();
    buildFrames();
    recalcFramesSize();
    promoteIcons();
    migrateTitlesToDataTip(document);
    updateRailOverflow();
    centerActiveChip();
}

// ── Mutations ──────────────────────────────────────

function setMode(mode) {
    if (!VALID_MODES.includes(mode) || mode === state.mode) return;
    if (mode === 'diff') {
        const allLayers = meta.layers.map(l => l.layer);
        const pair = pickDiffPair(state.layers, allLayers);
        if (!pair) return;  // only master exists → diff is disabled
        state.layers = pair;
    } else if (mode === 'single' && state.layers.length > 1) {
        state.layers = state.layers.slice(0, 1);
    }
    state.mode = mode;
    writeUrlState();
    renderAll();
}

function setViewport(vw) {
    if (!VALID_VW.has(vw) || vw === state.vw) return;
    state.vw = vw;
    writeUrlState();
    renderViewportControls();
    recalcFramesSize();
}

function setScale(scale) {
    if (!VALID_SCALE.has(scale) || scale === state.scale) return;
    state.scale = scale;
    writeUrlState();
    renderViewportControls();
    recalcFramesSize();
}

function setPage(file) {
    const pages = (meta && Array.isArray(meta.pages)) ? meta.pages : [];
    if (!pages.some(p => p.file === file) || file === currentPageFile()) return;
    state.page = file;
    writeUrlState();
    // Rebuild the panels so every iframe reloads the newly-selected page.
    buildFrames();
    recalcFramesSize();
    promoteIcons();
    migrateTitlesToDataTip(document);
}

function toggleLayer(layer) {
    const allLayers = meta.layers.map(l => l.layer);
    if (!allLayers.includes(layer)) return;

    if (state.mode === 'single') {
        state.layers = [layer];
    } else if (state.mode === 'diff') {
        // Diff is always exactly two layers. Clicking a chip "promotes"
        // it into the pair, dropping the older of the two.
        if (state.layers.includes(layer)) return;
        const kept = state.layers[state.layers.length - 1];
        const ordered = allLayers.filter(l => l === kept || l === layer);
        state.layers = ordered.length === 2 ? ordered : [kept, layer];
    } else {
        const idx = state.layers.indexOf(layer);
        if (idx >= 0) {
            if (state.layers.length === 1) return;
            state.layers.splice(idx, 1);
        } else {
            const merged = allLayers.filter(l => state.layers.includes(l) || l === layer);
            state.layers = merged;
        }
    }
    writeUrlState();
    renderAll();
}

// ── Wire up ────────────────────────────────────────

function bindControls() {
    document.querySelectorAll('#mode-switch button').forEach(b => {
        b.addEventListener('click', () => setMode(b.dataset.mode));
    });
    document.getElementById('vw-select').addEventListener('change', e => setViewport(e.target.value));
    document.getElementById('scale-select').addEventListener('change', e => setScale(e.target.value));
    document.getElementById('page-select').addEventListener('change', e => setPage(e.target.value));
    document.getElementById('sync-handle').addEventListener('click', () => sync.toggle());

    let resizePending = false;
    window.addEventListener('resize', () => {
        if (resizePending) return;
        resizePending = true;
        requestAnimationFrame(() => {
            resizePending = false;
            recalcFramesSize();
        });
    });
}

async function boot() {
    sync = new SyncManager();

    try {
        meta = await loadMeta();
    } catch (e) {
        document.getElementById('stage').innerHTML = '<p class="empty">Failed to load mockup metadata.</p>';
        console.error(e);
        return;
    }

    const allLayers = meta.layers.map(l => l.layer);
    if (allLayers.length === 0) {
        document.getElementById('stage').innerHTML = '<p class="empty">This mockup has no layers yet.</p>';
        setTitle();
        renderInfoPopover();
        promoteIcons();
        return;
    }

    const fromUrl = readUrlState();
    state.mode = fromUrl.mode || 'split';
    state.vw = fromUrl.vw || 'auto';
    state.scale = fromUrl.scale || 'fit';
    const pages = Array.isArray(meta.pages) ? meta.pages : [];
    state.page = (fromUrl.page && pages.some(p => p.file === fromUrl.page))
        ? fromUrl.page
        : ((pages[0] && pages[0].file) || null);
    const requested = (fromUrl.layers || defaultLayers(allLayers)).filter(l => allLayers.includes(l));
    state.layers = requested.length ? requested : defaultLayers(allLayers);
    if (state.mode === 'single' && state.layers.length > 1) {
        state.layers = state.layers.slice(0, 1);
    }
    if (state.mode === 'diff') {
        const pair = pickDiffPair(state.layers, allLayers);
        if (pair) {
            state.layers = pair;
        } else {
            state.mode = 'split';
        }
    }
    writeUrlState();

    setTitle();
    renderInfoPopover();
    bindControls();
    wireInfoPopover();
    wireRailArrows();
    wireTooltipEngine();
    renderAll();
    observeRail();
    sync.refresh();

    window.addEventListener('load', () => {
        promoteIcons();
        migrateTitlesToDataTip(document);
    });
}

document.addEventListener('DOMContentLoaded', boot);
