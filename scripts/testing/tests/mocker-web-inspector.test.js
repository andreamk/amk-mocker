'use strict';

const assert = require('node:assert/strict');
const { execFile, spawn } = require('node:child_process');
const { createInterface } = require('node:readline');
const { once } = require('node:events');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { promisify } = require('node:util');

const execFileAsync = promisify(execFile);
const SKILLS = path.resolve(__dirname, '../../../skills');
const MOCKER_DIR = path.join(SKILLS, 'amk-mocker');
const MOCKER_CLI = path.join(MOCKER_DIR, 'bin', 'mocker.js');
const INSPECTOR_DIR = path.join(SKILLS, 'amk-web-inspector');

async function runJson(cli, args) {
  const { stdout } = await execFileAsync(process.execPath, [cli, ...args], {
    cwd: MOCKER_DIR,
    maxBuffer: 2 * 1024 * 1024,
  });
  return JSON.parse(stdout);
}

test('imports a real multi-page Web Inspector capture', async (t) => {
  if (!fs.existsSync(path.join(INSPECTOR_DIR, 'bin', 'web-inspector.js'))) {
    t.skip('The sibling amk-web-inspector skill is not available.');
    return;
  }
  let chromium;
  try { ({ chromium } = require(path.join(INSPECTOR_DIR, 'node_modules', 'playwright'))); }
  catch {
    t.skip('The sibling Web Inspector runtime is not initialized.');
    return;
  }
  try {
    const probe = await chromium.launch();
    await probe.close();
  } catch (error) {
    t.skip(`Chromium cannot launch in this environment: ${error.message.split('\n')[0]}`);
    return;
  }

  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'skill_amk-mocker_'));
  const inspectorCli = path.join(root, 'amk-web-inspector', 'bin', 'web-inspector.js');
  t.after(async () => {
    try { await runJson(inspectorCli, ['engine-shutdown']); } catch {}
    fs.rmSync(root, { recursive: true, force: true });
  });
  // Give this run its own browser daemon and session store.
  const inspector = path.join(root, 'amk-web-inspector');
  fs.cpSync(path.join(INSPECTOR_DIR, 'bin'), path.join(inspector, 'bin'), { recursive: true });
  fs.symlinkSync(path.join(INSPECTOR_DIR, 'node_modules'), path.join(inspector, 'node_modules'), 'junction');
  const server = http.createServer((request, response) => {
    response.writeHead(200, { 'content-type': 'text/html' });
    const title = request.url === '/one' ? 'First page' : 'Second page';
    response.end(`<!doctype html><title>${title}</title><main>Captured</main>`);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const base = `http://127.0.0.1:${server.address().port}`;
  const urls = [`${base}/one`, `${base}/two`];
  const source = path.join(root, 'capture');
  const manifest = await runJson(inspectorCli, [
    'capture-html', '--url', urls[0], '--url', urls[1], '--out', source, '--screenshots',
  ]);
  const destination = path.join(root, 'mock');
  const specPath = path.join(root, 'spec.json');
  fs.writeFileSync(specPath, JSON.stringify({
    operation: 'new',
    destination,
    descriptor: { pages: urls.map((url, index) => ({ url, description: `Page ${index + 1}` })) },
    capture: { enabled: true, source_dir: source, manifest },
  }));

  const result = await runJson(MOCKER_CLI, ['create-project', '--spec', specPath]);
  assert.equal(result.captured.length, 4);
  assert.equal(fs.existsSync(path.join(destination, 'master', 'page1.html')), true);
  assert.equal(fs.existsSync(path.join(destination, 'master', 'page2.png')), true);

  const viewer = spawn(process.execPath, [path.join(MOCKER_DIR, 'bin/viewer.js'), '--mockups-dir', root]);
  t.after(() => viewer.kill());
  const lines = createInterface({ input: viewer.stdout });
  const [line] = await once(lines, 'line', { signal: AbortSignal.timeout(10000) });
  const info = await runJson(MOCKER_CLI, ['project-info', '--mock', destination, '--viewer-url', JSON.parse(line).url]);
  assert.equal(info.top.variant, 'master');
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(8000);
  const response = await page.goto(info.viewer);
  assert.equal(response.status(), 200);
  for (const file of ['page1.html', 'page2.html']) {
    await page.selectOption('#page-select', file);
    const frame = page.frameLocator('iframe[src*="/view/master/' + file + '"]').first();
    await frame.getByText('Captured', { exact: true }).waitFor();
  }
});
