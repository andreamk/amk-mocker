'use strict';

/**
 * web-inspector — DomInspection
 *
 * Inspects matched DOM nodes on a ready-to-read Page and returns the JSON
 * payload (url/status/captured_at/results). The in-page routine is a static
 * method because Playwright serializes it and runs it inside the page — it
 * cannot be a private method or close over `this`.
 */

const MAX_NODES_PER_SELECTOR = 10;

class DomInspection {
  #selectors;
  #props;
  #max;

  /** @param {{ selectors: string[], props?: string, max?: number }} opts */
  constructor(opts) {
    this.#selectors = opts.selectors;
    this.#props = opts.props || '';
    this.#max = opts.max || MAX_NODES_PER_SELECTOR;
  }

  static get maxNodesPerSelector() {
    return MAX_NODES_PER_SELECTOR;
  }

  /**
   * @param {import('playwright').Page} page ready-to-read page
   * @param {{ url: string, status: number|null }} ctx
   * @returns {Promise<object>} the JSON payload
   */
  async run(page, ctx) {
    // pageRoutine is serialized by Playwright and runs INSIDE the page, so it
    // must stay a non-private static (private # methods don't serialize).
    const results = await page.evaluate(DomInspection.pageRoutine, {
      selectors: this.#selectors,
      propsMode: this.#props,
      maxNodes: this.#max,
    });
    return {
      url: ctx.url,
      status: ctx.status,
      captured_at: new Date().toISOString(),
      results,
    };
  }

  /**
   * Runs INSIDE the page (serialized by Playwright — no closures over `this`,
   * cannot be a private # method). Builds a virgin baseline, queries each
   * selector, describes nodes, factors out shared styles.
   */
  static pageRoutine({ selectors, propsMode, maxNodes }) {
    const virgin = document.createElement('div');
    document.body.appendChild(virgin);
    const baseline = getComputedStyle(virgin);

    const baselineMap = {};
    for (let i = 0; i < baseline.length; i++) {
      const prop = baseline[i];
      baselineMap[prop] = baseline.getPropertyValue(prop);
    }
    virgin.remove();

    const extractProps = (cs) => {
      if (propsMode === 'all') {
        const out = {};
        for (let i = 0; i < cs.length; i++) {
          const prop = cs[i];
          if (prop.startsWith('--')) continue;
          out[prop] = cs.getPropertyValue(prop);
        }
        return out;
      }
      if (propsMode === 'non-default') {
        const out = {};
        for (let i = 0; i < cs.length; i++) {
          const prop = cs[i];
          if (prop.startsWith('--')) continue;
          const v = cs.getPropertyValue(prop);
          if (v !== baselineMap[prop]) out[prop] = v;
        }
        return out;
      }
      const list = propsMode.split(',').map((s) => s.trim()).filter(Boolean);
      const out = {};
      for (const prop of list) {
        out[prop] = cs.getPropertyValue(prop);
      }
      return out;
    };

    const describeNode = (el) => {
      const node = {
        tag: el.tagName.toLowerCase(),
        id: el.id || null,
        classes: Array.from(el.classList),
      };
      const styles = extractProps(getComputedStyle(el));
      if (Object.keys(styles).length > 0) node.styles = styles;
      return node;
    };

    const factorShared = (nodes) => {
      if (nodes.length < 2) return {};
      const first = nodes[0].styles;
      if (!first) return {};
      const shared = {};
      for (const key of Object.keys(first)) {
        const val = first[key];
        if (nodes.every((n) => n.styles && n.styles[key] === val)) shared[key] = val;
      }
      for (const n of nodes) {
        if (!n.styles) continue;
        for (const key of Object.keys(shared)) delete n.styles[key];
        if (Object.keys(n.styles).length === 0) delete n.styles;
      }
      return shared;
    };

    return selectors.map((sel) => {
      let nodeList;
      try {
        nodeList = document.querySelectorAll(sel);
      } catch (err) {
        return { selector: sel, error: `Invalid selector: ${err.message}`, matched: 0, nodes: [] };
      }
      const total = nodeList.length;
      const take = Math.min(total, maxNodes);
      const nodes = [];
      for (let i = 0; i < take; i++) {
        nodes.push(describeNode(nodeList[i]));
      }
      const shared_styles = factorShared(nodes);
      const entry = { selector: sel, matched: total };
      if (Object.keys(shared_styles).length > 0) entry.shared_styles = shared_styles;
      entry.nodes = nodes;
      return entry;
    });
  }
}

module.exports = { DomInspection };
