'use strict';

// ── SyncManager ────────────────────────────────────
// Sole owner of cross-panel scroll synchronization.

class SyncManager {
    constructor() {
        this.isOn = true;
        /** @type {Map<PanelController, Array<{el: EventTarget, fn: EventListener}>>} */
        this.bindings = new Map();
        this.isApplying = false;
    }

    toggle() {
        this.isOn = !this.isOn;
        const handle = document.getElementById('sync-handle');
        handle.setAttribute('aria-pressed', this.isOn ? 'true' : 'false');
        handle.innerHTML = `<i data-lucide="${this.isOn ? 'link' : 'unlink'}"></i>`;
        promoteIcons();
        this.refresh();
        if (this.isOn && controllers[0]) this.propagateFrom(controllers[0]);
    }

    // Single attach path. Called after structural changes and after each
    // panel becomes ready (so iframe.contentWindow listeners can attach
    // on a same-origin doc). Detaches everything first to guarantee no
    // stale or duplicate bindings.
    refresh() {
        this.detachAll();
        if (!this.isOn) return;
        for (const ctrl of controllers) this.attach(ctrl);
    }

    onPanelReady(ctrl) {
        // A panel that just loaded may now expose a same-origin
        // contentWindow; rebind only that panel's iframe listener.
        if (!this.isOn) return;
        this.detach(ctrl);
        this.attach(ctrl);
        // Snap the freshly-ready panel to the first panel's position.
        if (controllers[0] && controllers[0] !== ctrl) {
            this.propagateFrom(controllers[0]);
        }
    }

    attach(ctrl) {
        const fn = () => this.propagateFrom(ctrl);
        ctrl.frame.addEventListener('scroll', fn, { passive: true });
        this.bindings.set(ctrl, fn);
    }

    detach(ctrl) {
        const fn = this.bindings.get(ctrl);
        if (!fn) return;
        try { ctrl.frame.removeEventListener('scroll', fn); } catch { /* ignore */ }
        this.bindings.delete(ctrl);
    }

    detachAll() {
        for (const ctrl of [...this.bindings.keys()]) this.detach(ctrl);
    }

    propagateFrom(sourceCtrl) {
        if (this.isApplying) return;
        this.isApplying = true;

        const src = sourceCtrl.frame;
        const srcMaxX = Math.max(0, src.scrollWidth - src.clientWidth);
        const srcMaxY = Math.max(0, src.scrollHeight - src.clientHeight);
        const xRatio = srcMaxX > 0 ? src.scrollLeft / srcMaxX : 0;
        const yRatio = srcMaxY > 0 ? src.scrollTop / srcMaxY : 0;

        for (const ctrl of controllers) {
            if (ctrl === sourceCtrl) continue;
            const tgt = ctrl.frame;
            const tgtMaxX = Math.max(0, tgt.scrollWidth - tgt.clientWidth);
            const tgtMaxY = Math.max(0, tgt.scrollHeight - tgt.clientHeight);
            if (tgtMaxY === 0 && tgtMaxX === 0) continue;
            tgt.scrollLeft = xRatio * tgtMaxX;
            tgt.scrollTop = yRatio * tgtMaxY;
        }

        requestAnimationFrame(() => { this.isApplying = false; });
    }
}
