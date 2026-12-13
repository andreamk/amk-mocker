'use strict';

const fs = require('node:fs');

const { CachePaths } = require('../config/paths');
const { Command } = require('../cli/command');
const { requireHttpUrl } = require('../cli/url');
const { BrowserEngine } = require('../engine/browser-engine');
const { PageSession } = require('../engine/page-session');
const { RuntimeMissingError, CaptureError } = require('../cli/exit-codes');
const { SessionStore } = require('../auth/session-store');
const { SessionValidator } = require('../auth/session-validator');

const OVERLAY_ID = '__web_inspector_login_overlay__';
const SAVE_BINDING = '__webInspectorSaveSession__';

class LoginCommand extends Command {
  usage() {
    return 'Usage: node web-inspector.js login --url <URL> [--scope-url <URL>]';
  }

  parseArgs(argv) {
    const args = { url: null, scopeUrl: null };
    for (let index = 0; index < argv.length; index++) {
      const arg = argv[index];
      if (arg === '--url') args.url = argv[++index];
      else if (arg === '--scope-url') args.scopeUrl = argv[++index];
      else if (arg === '--help' || arg === '-h') { this.printUsage(); process.exit(0); }
      else this.usageError(`Unknown argument: ${arg}`);
    }
    if (!args.url) this.usageError('Missing required argument: --url <URL>.');
    if (args.scopeUrl === undefined) this.usageError('Missing value for --scope-url <URL>.');
    args.url = requireHttpUrl(args.url, '--url');
    if (args.scopeUrl) args.scopeUrl = requireHttpUrl(args.scopeUrl, '--scope-url');
    return args;
  }

  async execute({ url, scopeUrl }) {
    LoginCommand.requireDisplay();
    const canonicalUrl = scopeUrl || url;
    const validationArea = { prefix: SessionStore.prefixOf(canonicalUrl), authSelector: null };
    if (!SessionStore.covers(validationArea.prefix, SessionStore.prefixOf(url))) {
      this.usageError(`--scope-url must cover --url: ${scopeUrl}`);
    }

    CachePaths.ensureSessionsDir();
    const store = new SessionStore();
    const slot = store.reserve(canonicalUrl);
    const engine = new BrowserEngine();
    try {
      const browser = await engine.launch({ headless: false });
      const context = await browser.newContext({
        ignoreHTTPSErrors: PageSession.shouldIgnoreHttpsErrors(url),
      });
      const result = await this.#runInteractive(context, url, validationArea, store, slot);
      process.stdout.write(JSON.stringify({
        command: 'login',
        scope: slot.prefix,
        validatedUrl: result.finalUrl,
        saved: true,
      }, null, 2) + '\n');
    } finally {
      await engine.close();
    }
  }

  async #runInteractive(context, url, validationArea, store, slot) {
    let resolveDone;
    const done = new Promise((resolve) => { resolveDone = resolve; });

    await context.exposeBinding(SAVE_BINDING, async (source) => {
      let tempPath = null;
      try {
        const validation = await SessionValidator.check(source.page, validationArea, {
          requireContent: true,
          overlayId: OVERLAY_ID,
          expectedUrl: url,
        });
        if (!validation.valid) return { ok: false, message: validation.reason };

        tempPath = `${slot.filePath}.${process.pid}.${Date.now()}.tmp`;
        const state = await context.storageState();
        fs.writeFileSync(tempPath, JSON.stringify(state), { mode: 0o600, flag: 'wx' });
        store.replaceCanonical(tempPath, slot.prefix, slot.file, new Date().toISOString());
        resolveDone({ finalUrl: source.page.url() });
        return { ok: true, message: '' };
      } catch (error) {
        if (tempPath) {
          try { fs.rmSync(tempPath, { force: true }); } catch {}
        }
        resolveDone(error);
        return { ok: false, message: error.message };
      }
    });

    await context.addInitScript(LoginCommand.overlayScript(OVERLAY_ID, SAVE_BINDING));
    const page = await context.newPage();
    page.on('close', () => resolveDone(new CaptureError('Login window closed before the session was saved.')));
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    process.stderr.write([
      `A browser window opened at: ${url}`,
      'Log in there, then click "Save session & close" in the page.',
      'The session is saved only when the requested target is authenticated and non-empty.',
      '',
    ].join('\n'));

    const result = await done;
    if (result instanceof Error) throw result;
    return result;
  }

  static requireDisplay() {
    if (process.env.DISPLAY || process.env.WAYLAND_DISPLAY) return;
    throw new RuntimeMissingError(
      'No graphical display available for interactive login.',
      [
        '',
        'Interactive login needs a graphical environment to show its browser window.',
        'None was detected (no DISPLAY or WAYLAND_DISPLAY).',
        'Run the command in a graphical environment and retry.',
        '',
      ].join('\n')
    );
  }

  static overlayScript(overlayId, binding) {
    return `(${injectOverlay.toString()})(${JSON.stringify(overlayId)}, ${JSON.stringify(binding)});`;
  }
}

function injectOverlay(overlayId, binding) {
  const mount = () => {
    if (document.getElementById(overlayId) || !document.body) return;
    const button = document.createElement('button');
    button.id = overlayId;
    button.textContent = '✓ Save session & close';
    button.setAttribute('style', [
      'position:fixed', 'top:12px', 'right:12px', 'z-index:2147483647',
      'padding:10px 16px', 'font:600 14px system-ui,sans-serif',
      'color:#fff', 'background:#16a34a', 'border:none', 'border-radius:8px',
      'box-shadow:0 2px 10px rgba(0,0,0,.35)', 'cursor:pointer',
      'max-width:420px', 'white-space:normal',
    ].join(';'));
    button.addEventListener('click', async () => {
      button.disabled = true;
      button.textContent = 'Saving…';
      button.style.background = '#16a34a';
      try {
        const result = await window[binding]();
        if (!result || result.ok !== true) {
          button.disabled = false;
          button.style.background = '#b91c1c';
          button.textContent = `✗ ${result && result.message ? result.message : 'Session validation failed'}`;
        }
      } catch (error) {
        button.disabled = false;
        button.style.background = '#b91c1c';
        button.textContent = `✗ ${error && error.message ? error.message : 'Session save failed'}`;
      }
    });
    document.body.appendChild(button);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
  else mount();
}

module.exports = { LoginCommand };
