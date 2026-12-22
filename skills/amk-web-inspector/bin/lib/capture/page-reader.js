'use strict';

/**
 * web-inspector — PageReader
 *
 * Reads the content of a ready-to-read Page as Markdown, hidden content
 * included (collapsed accordions, inactive tabs). The in-page routine clones
 * the rendered body, drops non-content elements and hidden ones that carry no
 * information (judged on the live nodes, after JavaScript ran) and absolutizes links.
 * Visible iframes are read the same way and inlined where they appear; the
 * cleaned HTML is then converted to Markdown with Turndown.
 */

const { BrowserEngine } = require('../engine/browser-engine');

const MAX_FRAME_DEPTH = 3;

class PageReader {
  /**
   * @param {import('playwright').Page} page ready-to-read page
   * @param {{ url: string, status: number|null }} ctx
   * @returns {Promise<object>} the JSON payload
   */
  async run(page, ctx) {
    const html = await PageReader.#readFrame(page.mainFrame(), 0);
    return {
      command: 'read',
      url: ctx.url,
      status: ctx.status,
      captured_at: new Date().toISOString(),
      title: await page.title(),
      markdown: PageReader.toMarkdown(html),
    };
  }

  /** Cleaned body HTML of `frame`, with its visible iframes read and inlined. */
  static async #readFrame(frame, depth) {
    const { html, frames } = await frame.evaluate(PageReader.pageRoutine);
    if (!frames.length) return html;
    const iframes = await frame.evaluateHandle(() => Array.from(document.querySelectorAll('iframe')));
    let result = html;
    for (const index of frames) {
      let inner = '';
      if (depth < MAX_FRAME_DEPTH) {
        try {
          const element = (await iframes.evaluateHandle((list, i) => list[i], index)).asElement();
          const child = element && await element.contentFrame();
          if (child) {
            await child.waitForLoadState('load');
            inner = await PageReader.#readFrame(child, depth + 1);
          }
        } catch {
          // A frame that detaches or refuses evaluation contributes no content.
        }
      }
      // A replacer function keeps `$` sequences in the frame HTML literal.
      result = result.replace(`<div data-wi-frame="${index}"></div>`, () => `<div>${inner}</div>`);
    }
    await iframes.dispose();
    return result;
  }

  /** Convert cleaned body HTML to Markdown, with GFM-style tables. */
  static toMarkdown(html) {
    const TurndownService = BrowserEngine.loadModule('turndown');
    const turndown = new TurndownService({ headingStyle: 'atx', codeBlockStyle: 'fenced', bulletListMarker: '-' });
    // Links wrapping rendered blocks keep their text on one line.
    turndown.addRule('link', {
      filter: (node) => node.nodeName === 'A' && Boolean(node.getAttribute('href')),
      replacement: (content, node) => {
        const text = content.replace(/\s*\n+\s*/g, ' ').trim();
        const href = node.getAttribute('href').replace(/([\\()])/g, '\\$1');
        return text ? `[${text}](${href})` : '';
      },
    });
    // Form controls arrive as the text they show on screen, emitted unescaped.
    turndown.addRule('field', {
      filter: (node) => node.nodeName === 'WI-FIELD',
      replacement: (content, node) => node.getAttribute('data-text'),
    });
    turndown.addRule('tableCell', {
      filter: ['th', 'td'],
      replacement: (content) => {
        // Turndown has already escaped ordinary text. Keep escape pairs intact.
        const cell = content.replace(/\s+/g, ' ').trim();
        const escaped = cell.replace(/\\.|\|/g, (token) => token === '|' ? '\\|' : token);
        return ` ${escaped} |`;
      },
    });
    turndown.addRule('tableRow', {
      filter: 'tr',
      replacement: (content, node) => {
        let row = `|${content}\n`;
        if (PageReader.#isFirstRow(node)) {
          const cells = Array.from(node.childNodes).filter((child) => ['TH', 'TD'].includes(child.nodeName));
          row += `|${' --- |'.repeat(cells.length)}\n`;
        }
        return row;
      },
    });
    turndown.addRule('table', {
      filter: 'table',
      replacement: (content) => `\n\n${content.replace(/\n+/g, '\n').trim()}\n\n`,
    });
    return turndown.turndown(html)
      // Non-printable characters (controls, zero-width marks, icon-font private-use glyphs) are not text.
      .replace(/[^\P{C}\n\t]/gu, '')
      .replace(/^[ \t]+$/gm, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  static #isFirstRow(row) {
    let table = row.parentNode;
    while (table && table.nodeName !== 'TABLE') table = table.parentNode;
    return Boolean(table) && table.querySelector('tr') === row;
  }

  /**
   * Runs INSIDE the page (serialized by Playwright — no closures, cannot be a
   * private # method). Live and cloned trees share structure, so the n-th
   * element of each querySelectorAll list is the same node. Each visible
   * iframe becomes a `data-wi-frame` placeholder carrying its document index;
   * each button and form control becomes a `wi-field` carrying the text it
   * shows (a textarea becomes a quote).
   */
  static pageRoutine() {
    const DROP = new Set(['script', 'style', 'noscript', 'template', 'canvas', 'svg', 'object', 'embed', 'link', 'meta']);
    // Tags Turndown already separates as blocks; other elements rendered as
    // blocks (column flex and single-column grid items, display:block spans and links) are wrapped.
    const BLOCK = new Set(['address', 'article', 'aside', 'blockquote', 'dd', 'details', 'div', 'dl', 'dt', 'fieldset',
      'figcaption', 'figure', 'footer', 'form', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header', 'hr', 'li', 'main', 'nav',
      'ol', 'p', 'pre', 'section', 'summary', 'table', 'tbody', 'td', 'tfoot', 'th', 'thead', 'tr', 'ul']);
    // Generic containers that read inline when they sit in a row with inline-only content.
    const INLINEABLE = new Set(['article', 'div', 'footer', 'header', 'p', 'section']);

    const field = (text) => {
      const marker = document.createElement('wi-field');
      marker.setAttribute('data-text', text);
      marker.textContent = text;
      return marker;
    };
    const entry = (el) => {
      const value = el.value.replace(/\s+/g, ' ').trim();
      if (value) return value;
      const placeholder = (el.placeholder || '').trim();
      return placeholder ? `_${placeholder}_` : '____';
    };
    // What a button or form control shows on screen; null for any other element.
    const control = (el) => {
      const name = el.localName;
      if (name === 'button' || (name !== 'a' && el.getAttribute('role') === 'button')) {
        const label = (el.innerText || el.getAttribute('aria-label') || el.title || '')
          .replace(/[^\P{C}\n\t]/gu, '').replace(/\s+/g, ' ').trim();
        return label ? field(`[${label}]`) : document.createTextNode('');
      }
      if (name === 'textarea') {
        const quote = document.createElement('blockquote');
        if (el.value.trim()) {
          el.value.trim().split('\n').forEach((line, n) => {
            if (n) quote.append(document.createElement('br'));
            quote.append(line);
          });
        } else {
          quote.append(field(entry(el)));
        }
        return quote;
      }
      if (name === 'select') {
        const chosen = Array.from(el.selectedOptions, (option) => option.text.trim()).filter(Boolean);
        return field(`[select: ${chosen.length ? chosen.join(', ') : '____'}]`);
      }
      if (name === 'progress') return field(`[progress: ${el.position < 0 ? '…' : `${Math.round(el.position * 100)}%`}]`);
      if (name === 'meter') {
        const span = el.max - el.min;
        return field(`[meter: ${Math.round(span ? ((el.value - el.min) / span) * 100 : 0)}%]`);
      }
      if (name !== 'input') return null;
      switch (el.type) {
        case 'checkbox': return field(el.checked ? '[x]' : '[ ]');
        case 'radio': return field(el.checked ? '(•)' : '( )');
        case 'submit': return field(`[${el.value || 'Submit'}]`);
        case 'reset': return field(`[${el.value || 'Reset'}]`);
        case 'button': return el.value ? field(`[${el.value}]`) : document.createTextNode('');
        case 'image': return field(`[${el.alt || 'Submit'}]`);
        // Never expose a typed password.
        case 'password': return field(`[input: ${el.value ? '••••••••' : entry(el)}]`);
        case 'file': return field(`[file: ${el.files.length ? Array.from(el.files, (file) => file.name).join(', ') : 'No file chosen'}]`);
        case 'range': return field(`[range: ${el.value}]`);
        case 'color': return field(`[color: ${el.value}]`);
        default: return field(`[input: ${entry(el)}]`);
      }
    };
    // Row flex items and the cells of a multi-column grid sit side by side.
    const inRow = (el) => {
      const parent = el.parentElement;
      if (!parent) return false;
      const style = getComputedStyle(parent);
      if (style.display.endsWith('grid')) return style.gridTemplateColumns.trim().split(/\s+/).length > 1;
      return style.display.endsWith('flex') && style.flexDirection.startsWith('row');
    };
    const keepsBreaks = (style) => ['preserve', 'preserve-breaks', 'break-spaces'].includes(style.whiteSpaceCollapse)
      || /^(pre|pre-wrap|pre-line|break-spaces)$/.test(style.whiteSpace);
    const inlineOnly = (el) => Array.from(el.children).every((child) => getComputedStyle(child).display.startsWith('inline'));
    // Text as a copy would give it: innerText doubles the <br> that highlighters end each block line with.
    const copiedText = (el) => {
      const selection = getSelection();
      selection.selectAllChildren(el);
      const text = selection.toString();
      selection.removeAllRanges();
      // Unselectable text (user-select: none) copies as nothing.
      return text || el.innerText;
    };

    const clone = document.body.cloneNode(true);
    const live = document.body.querySelectorAll('*');
    const copy = clone.querySelectorAll('*');
    const iframes = Array.from(document.querySelectorAll('iframe'));
    const remove = [];
    const frames = [];
    let codeRoot = null;
    for (let i = 0; i < live.length; i++) {
      const el = live[i];
      const name = el.localName;
      let node = copy[i];
      // A <pre> was replaced by its rendered text: its descendants are already read.
      if (codeRoot && codeRoot.contains(el)) continue;
      if (DROP.has(name) || (name === 'input' && el.type === 'hidden')) { remove.push(node); continue; }
      const style = getComputedStyle(el);
      const display = style.display;
      // display:contents boxes report as invisible while their children render.
      const visible = name === 'br' || display === 'contents' || el.checkVisibility({ visibilityProperty: true });
      // Hidden content is read, except closed dialogs and what assistive technology is told to skip.
      // Visible aria-hidden content stays: modal libraries set it on the whole page behind an open dialog.
      if (!visible && (el.closest('[aria-hidden="true"]') || name === 'dialog'
        || ['dialog', 'alertdialog'].includes(el.getAttribute('role')))) { remove.push(node); continue; }
      if (name === 'br' || display === 'contents') continue;
      if (name === 'pre') {
        // Highlighters draw each line as a block or end it with <br>, which Turndown's textContent loses.
        const code = document.createElement('code');
        code.className = el.querySelector(':scope > code')?.className || '';
        code.textContent = copiedText(el);
        const pre = document.createElement('pre');
        pre.append(code);
        node.replaceWith(pre);
        codeRoot = el;
        continue;
      }
      if (name === 'iframe') {
        // Zero-area frames (trackers, hidden widgets) are not seen; clientWidth excludes the default border.
        if (!el.clientWidth || !el.clientHeight) { remove.push(node); continue; }
        const index = iframes.indexOf(el);
        const placeholder = document.createElement('div');
        placeholder.setAttribute('data-wi-frame', String(index));
        node.replaceWith(placeholder);
        frames.push(index);
        continue;
      }
      if (name === 'a' && el.hasAttribute('href')) node.setAttribute('href', el.href);
      if (name === 'img') {
        const src = el.currentSrc || el.src;
        // Inline data images have no usable URL: keep them as a labelled image marker.
        if (src.startsWith('data:')) {
          const marker = field(`[image: ${el.alt.trim() || '____'}]`);
          node.replaceWith(marker);
          marker.before(' ');
          marker.after(' ');
          continue;
        }
        node.setAttribute('src', src);
      }
      const replacement = control(el);
      if (replacement !== null) {
        node.replaceWith(replacement);
        node = replacement;
        // Controls are separate boxes on screen, never glued to the text around them.
        if (node.localName === 'wi-field') { node.before(' '); node.after(' '); }
      } else if (name !== 'pre' && !el.closest('pre') && keepsBreaks(style)) {
        // Line breaks kept by CSS rather than a <pre> would be collapsed by Turndown: make them explicit.
        for (const text of Array.from(node.childNodes)) {
          if (text.nodeType !== Node.TEXT_NODE || !text.data.includes('\n')) continue;
          text.replaceWith(...text.data.split('\n').flatMap((part, n) => (n ? [document.createElement('br'), part] : [part])));
        }
      }
      if (inRow(el)) {
        // Items laid out side by side read as one line, separated by a space.
        if (INLINEABLE.has(name) && inlineOnly(el)) {
          const span = document.createElement('span');
          span.append(...node.childNodes);
          node.replaceWith(span);
          node = span;
        }
        if (!BLOCK.has(name) || node.localName === 'span') node.after(' ');
        continue;
      }
      // Hidden elements have no rendered box: only the tags Turndown knows as blocks separate them.
      const blockLike = !['none', 'list-item'].includes(display) && !display.startsWith('inline') && !display.startsWith('table');
      if (blockLike && !BLOCK.has(name)) {
        const wrapper = document.createElement('div');
        node.replaceWith(wrapper);
        wrapper.appendChild(node);
      }
    }
    for (const target of remove) target.remove();
    return { html: clone.innerHTML, frames };
  }
}

module.exports = { PageReader };
