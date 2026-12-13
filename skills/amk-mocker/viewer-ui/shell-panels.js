'use strict';

// The iframe is sized to the page's full content height, so its
// inner document must never scroll itself — scrolling belongs to
// the outer .panel-frame. Inject `overflow: hidden` on html+body
// of the iframe doc. Same-origin only; cross-origin silently skips.
function suppressInnerScroll(iframe) {
    try {
        const doc = iframe.contentDocument;
        if (!doc) return;
        let style = doc.getElementById('__mck_no_scroll');
        if (!style) {
            style = doc.createElement('style');
            style.id = '__mck_no_scroll';
            style.textContent = 'html,body{overflow:hidden!important;}';
            (doc.head || doc.documentElement).appendChild(style);
        }
    } catch { /* cross-origin */ }
}

function computeScale(frame, vwPx) {
    if (state.scale === 'fit') {
        const hostW = frame.clientWidth;
        if (!hostW || hostW <= 0) return 1;  // unlaid host: skip
        return Math.min(1, hostW / vwPx);
    }
    const s = parseFloat(state.scale);
    return Number.isFinite(s) && s > 0 ? s : 1;
}

function readContentHeight(iframe, vwPx) {
    try {
        const doc = iframe.contentDocument;
        if (doc && doc.body) {
            // With hidden overflow, scrollHeight can stay stale as the body resizes.
            const h = doc.body.getBoundingClientRect().height;
            if (h > 0) return Math.ceil(h);
        }
    } catch { /* cross-origin */ }
    return Math.round(vwPx * 9 / 16);
}

// ── PanelController ────────────────────────────────
// Sole owner of one panel's geometry. apply() is idempotent and is the
// ONLY function that writes to .scale-wrap and iframe styles.

class PanelController {
    constructor(layer) {
        this.layer = layer;
        this.isReady = false;
        this.ro = null;

        const entry = meta.layers.find(l => l.layer === layer);
        const url = `/m/${encodeURIComponent(MOCK_NAME)}/view/${encodeURIComponent(layer)}/${encodeURIComponent(currentPageFile())}`;

        const panel = document.createElement('div');
        panel.className = 'panel';

        const head = document.createElement('div');
        head.className = 'panel-head';

        const tag = document.createElement('span');
        tag.className = 'layer-tag';
        tag.textContent = layer;
        head.appendChild(tag);

        const desc = document.createElement('div');
        desc.className = 'desc';
        head.appendChild(desc);

        const descText = layer === 'master'
            ? 'starting state'
            : (entry && entry.change && entry.change.step_summary) || '';

        const info = document.createElement('span');
        info.className = 'panel-info';
        if (descText) info.title = descText;
        const infoIcon = document.createElement('i');
        infoIcon.setAttribute('data-lucide', 'info');
        info.appendChild(infoIcon);
        head.appendChild(info);

        const open = document.createElement('a');
        open.className = 'open';
        open.href = url;
        open.target = '_blank';
        open.rel = 'noopener';
        open.title = 'Open in new tab';
        const openIcon = document.createElement('i');
        openIcon.setAttribute('data-lucide', 'external-link');
        open.appendChild(openIcon);
        head.appendChild(open);

        panel.appendChild(head);

        const frame = document.createElement('div');
        frame.className = 'panel-frame';

        const wrap = document.createElement('div');
        wrap.className = 'scale-wrap';

        const iframe = document.createElement('iframe');
        iframe.src = url;
        iframe.title = `Mockup ${layer}`;
        iframe.loading = 'eager';

        wrap.appendChild(iframe);
        frame.appendChild(wrap);
        panel.appendChild(frame);

        this.panel = panel;
        this.frame = frame;
        this.wrap = wrap;
        this.iframe = iframe;

        iframe.addEventListener('load', () => {
            this.isReady = true;
            suppressInnerScroll(this.iframe);
            this.apply();
            sync.onPanelReady(this);
        });
    }

    apply() {
        const { wrap, iframe, frame } = this;

        suppressInnerScroll(this.iframe);

        const isAuto = state.vw === 'auto';
        frame.classList.toggle('viewport-auto', isAuto);
        frame.classList.toggle('viewport-fixed', !isAuto);

        const targetW = isAuto ? (frame.clientWidth || 0) : parseInt(state.vw, 10);
        iframe.style.width = targetW + 'px';

        if (!this.isReady || targetW <= 0) {
            const skel = Math.round((targetW || 800) * 9 / 16);
            iframe.style.height = skel + 'px';
            iframe.style.transform = '';
            wrap.style.width = targetW + 'px';
            wrap.style.height = skel + 'px';
            return;
        }

        const contentH = readContentHeight(iframe, targetW);
        const scale = isAuto ? 1 : computeScale(frame, targetW);

        iframe.style.height = contentH + 'px';
        iframe.style.transform = scale === 1 ? '' : `scale(${scale})`;
        wrap.style.width = (targetW * scale) + 'px';
        wrap.style.height = (contentH * scale) + 'px';
    }

    destroy() {
        this.isReady = false;
    }
}

// ── DiffPanelController ────────────────────────────
// A panel that overlays two layers (old + new) inside its frame and
// blends them with mix-blend-mode: difference. Same public shape as
// PanelController so SyncManager and buildFrames treat it uniformly.

class DiffPanelController {
    constructor(oldLayer, newLayer) {
        this.layer = `${oldLayer}∆${newLayer}`;  // synthetic id for diagnostics
        this.oldLayer = oldLayer;
        this.newLayer = newLayer;
        this.isReadyOld = false;
        this.isReadyNew = false;

        const pageFile = currentPageFile();
        const oldUrl = `/m/${encodeURIComponent(MOCK_NAME)}/view/${encodeURIComponent(oldLayer)}/${encodeURIComponent(pageFile)}`;
        const newUrl = `/m/${encodeURIComponent(MOCK_NAME)}/view/${encodeURIComponent(newLayer)}/${encodeURIComponent(pageFile)}`;

        const panel = document.createElement('div');
        panel.className = 'panel panel-diff';

        const head = document.createElement('div');
        head.className = 'panel-head';

        const tag = document.createElement('span');
        tag.className = 'layer-tag';
        tag.textContent = `${oldLayer} ∆ ${newLayer}`;
        head.appendChild(tag);

        const desc = document.createElement('div');
        desc.className = 'desc';
        head.appendChild(desc);

        const info = document.createElement('span');
        info.className = 'panel-info';
        info.title = `Difference overlay: ${oldLayer} vs ${newLayer}`;
        const infoIcon = document.createElement('i');
        infoIcon.setAttribute('data-lucide', 'layers-2');
        info.appendChild(infoIcon);
        head.appendChild(info);

        panel.appendChild(head);

        const frame = document.createElement('div');
        frame.className = 'panel-frame diff-frame';

        // The frame holds a stack: an outer wrap that owns the
        // intrinsic size, with two scale-wraps absolutely positioned
        // on top of each other.
        const stack = document.createElement('div');
        stack.className = 'diff-stack';

        const wrapOld = document.createElement('div');
        wrapOld.className = 'scale-wrap diff-old';
        const iframeOld = document.createElement('iframe');
        iframeOld.src = oldUrl;
        iframeOld.title = `Mockup ${oldLayer}`;
        iframeOld.loading = 'eager';
        wrapOld.appendChild(iframeOld);

        const wrapNew = document.createElement('div');
        wrapNew.className = 'scale-wrap diff-new';
        const iframeNew = document.createElement('iframe');
        iframeNew.src = newUrl;
        iframeNew.title = `Mockup ${newLayer}`;
        iframeNew.loading = 'eager';
        wrapNew.appendChild(iframeNew);

        stack.appendChild(wrapOld);
        stack.appendChild(wrapNew);
        frame.appendChild(stack);
        panel.appendChild(frame);

        this.panel = panel;
        this.frame = frame;
        this.stack = stack;
        this.wrapOld = wrapOld;
        this.wrapNew = wrapNew;
        this.iframeOld = iframeOld;
        this.iframeNew = iframeNew;

        // Expose .wrap/.iframe pointing to the "new" layer so any code
        // that still inspects ctrl.iframe (e.g. for centering or
        // measurement) sees a consistent value.
        this.wrap = wrapNew;
        this.iframe = iframeNew;

        iframeOld.addEventListener('load', () => {
            this.isReadyOld = true;
            suppressInnerScroll(iframeOld);
            this.apply();
            sync.onPanelReady(this);
        });
        iframeNew.addEventListener('load', () => {
            this.isReadyNew = true;
            suppressInnerScroll(iframeNew);
            this.apply();
            sync.onPanelReady(this);
        });
    }

    get isReady() {
        return this.isReadyOld && this.isReadyNew;
    }

    apply() {
        const { frame, stack, wrapOld, wrapNew, iframeOld, iframeNew } = this;

        suppressInnerScroll(iframeOld);
        suppressInnerScroll(iframeNew);

        const isAuto = state.vw === 'auto';
        frame.classList.toggle('viewport-auto', isAuto);
        frame.classList.toggle('viewport-fixed', !isAuto);

        const targetW = isAuto ? (frame.clientWidth || 0) : parseInt(state.vw, 10);
        iframeOld.style.width = targetW + 'px';
        iframeNew.style.width = targetW + 'px';

        if (targetW <= 0) {
            const skel = Math.round(800 * 9 / 16);
            for (const [w, f] of [[wrapOld, iframeOld], [wrapNew, iframeNew]]) {
                f.style.height = skel + 'px';
                f.style.transform = '';
                w.style.width = targetW + 'px';
                w.style.height = skel + 'px';
            }
            stack.style.width = targetW + 'px';
            stack.style.height = skel + 'px';
            return;
        }

        const contentHOld = readContentHeight(iframeOld, targetW);
        const contentHNew = readContentHeight(iframeNew, targetW);
        const scale = isAuto ? 1 : computeScale(frame, targetW);

        iframeOld.style.height = contentHOld + 'px';
        iframeNew.style.height = contentHNew + 'px';
        iframeOld.style.transform = scale === 1 ? '' : `scale(${scale})`;
        iframeNew.style.transform = scale === 1 ? '' : `scale(${scale})`;

        const wrapW = targetW * scale;
        wrapOld.style.width = wrapW + 'px';
        wrapNew.style.width = wrapW + 'px';
        wrapOld.style.height = (contentHOld * scale) + 'px';
        wrapNew.style.height = (contentHNew * scale) + 'px';

        // Stack collapses to max of the two heights so the frame's
        // scrollable area covers both layers.
        const stackH = Math.max(contentHOld, contentHNew) * scale;
        stack.style.width = wrapW + 'px';
        stack.style.height = stackH + 'px';
    }

    destroy() {
        this.isReadyOld = false;
        this.isReadyNew = false;
    }
}
