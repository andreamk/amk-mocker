'use strict';

const assert = require('node:assert/strict');
const { execFile } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { promisify } = require('node:util');

const execFileAsync = promisify(execFile);
const { isolatedSkill } = require('./isolated-skill');
const SKILL_DIR = isolatedSkill(test);
const CLI = path.join(SKILL_DIR, 'bin', 'web-inspector.js');

async function run(args) {
  const { stdout, stderr } = await execFileAsync(process.execPath, [CLI, ...args], {
    cwd: SKILL_DIR,
    maxBuffer: 2 * 1024 * 1024,
  });
  return { output: JSON.parse(stdout), stderr };
}

// Every form control and the flex/grid layouts around them, as read mode must render them.
const FORM_PAGE = "<!doctype html><title>Form</title>\n<style>.row{display:flex;gap:6px}.col{display:flex;flex-direction:column}.grid{display:grid;grid-template-columns:1fr 1fr}</style>\n<header class=\"row\"><span>Brand</span><span>Notice</span><button>Share</button><a href=\"/login\">Sign in</a></header>\n<form>\n<label class=\"row\"><input type=\"checkbox\" checked><span>Row checked</span></label>\n<label class=\"row\"><input type=\"checkbox\"><div>Row div label</div></label>\n<label><input type=\"radio\" name=\"r\" checked> Radio on</label>\n<label><input type=\"radio\" name=\"r\"> Radio off</label>\n<p>Text <input type=\"text\" value=\"hello\"> Empty <input type=\"text\" placeholder=\"Your name\"> Bare <input type=\"text\"></p>\n<p>Password <input type=\"password\" value=\"secret\"></p>\n<p>Email <input type=\"email\" value=\"a@b.c\"> Number <input type=\"number\" value=\"42\"> Date <input type=\"date\" value=\"2026-10-19\"></p>\n<p>Range <input type=\"range\" value=\"30\"> Color <input type=\"color\" value=\"#ff0000\"> File <input type=\"file\"></p>\n<p>Select <select><option>One</option><option selected>Two</option></select> Multi <select multiple><option selected>A</option><option>B</option><option selected>C</option></select></p>\n<p>Notes <textarea placeholder=\"Write here\"></textarea> Filled <textarea>line one\nline two</textarea></p>\n<p>Progress <progress value=\"40\" max=\"100\"></progress> Meter <meter value=\"0.75\"></meter></p>\n<p>Pic <img src=\"data:image/png;base64,AAAA\" alt=\"Logo\"> <img src=\"/photo.png\" alt=\"Photo\"></p>\n<p><input type=\"submit\" value=\"Send\"> <input type=\"reset\"> <input type=\"button\" value=\"Click\"> <input type=\"hidden\" value=\"nope\"></p>\n<div class=\"col\"><span>Column one</span><span>Column two</span></div>\n<div class=\"grid\"><span>Cell A</span><span>Cell B</span></div>\n<label class=\"grid\"><input type=\"checkbox\"><div>Grid label</div></label>\n<button><span>&#xE027;</span> Iconed</button>\n<div style=\"font-family:monospace;white-space:pre-wrap\">08:02 user 4f1a\naction=draft\ndecided: approved</div>\n<div class=\"row\"><div><h3>Card one</h3><p>Body one</p></div><div><h3>Card two</h3><p>Body two</p></div></div>\n</form>\n<script>document.querySelector('input[type=text]').value = 'hello typed';</script>";

const FORM_MARKDOWN = [
  'Brand Notice [Share] [Sign in](/login)',
  '[x] Row checked',
  '[ ] Row div label',
  '(•) Radio on ( ) Radio off',
  'Text [input: hello typed] Empty [input: _Your name_] Bare [input: ____]',
  'Password [input: ••••••••]',
  'Email [input: a@b.c] Number [input: 42] Date [input: 2026-10-19]',
  'Range [range: 30] Color [color: #ff0000] File [file: No file chosen]',
  'Select [select: Two] Multi [select: A, C]',
  'Notes',
  '> _Write here_',
  'Filled',
  '> line one  \n> line two',
  'Progress [progress: 40%] Meter [meter: 75%]',
  'Pic [image: Logo] ![Photo](/photo.png)',
  '[Send] [Reset] [Click]',
  'Column one',
  'Column two',
  'Cell A Cell B',
  '[ ] Grid label',
  '[Iconed]',
  '08:02 user 4f1a  \naction=draft  \ndecided: approved',
  '### Card one',
  'Body one',
  '### Card two',
  'Body two',
].join('\n\n');

function fixtureServer() {
  return http.createServer((request, response) => {
    if (request.url === '/style.css') {
      response.writeHead(200, { 'content-type': 'text/css' });
      response.end('.target{color:rgb(10, 20, 30);width:120px;height:40px}.panel[hidden]{display:none}');
      return;
    }
    if (request.url === '/framed') {
      response.writeHead(200, { 'content-type': 'text/html' });
      response.end('<!doctype html><header style="display:flex"><span>Brand</span><span>Notice</span></header><p>Host</p><iframe src="/inner" width="400" height="200"></iframe><iframe src="/inner" width="0" height="0"></iframe>');
      return;
    }
    if (request.url === '/form') {
      response.writeHead(200, { 'content-type': 'text/html' });
      response.end(FORM_PAGE);
      return;
    }
    if (request.url === '/hidden') {
      response.writeHead(200, { 'content-type': 'text/html' });
      response.end('<!doctype html><details><summary>Question</summary><p>Collapsed answer</p></details><div role="tabpanel" hidden><p>Inactive tab</p></div><p style="visibility:hidden">Invisible note</p><div aria-hidden="true" hidden>Skipped icon</div><p aria-hidden="true">Visible decoration</p><dialog><p>Closed dialog</p></dialog><div role="dialog" style="display:none">Hidden modal</div><input type="hidden" value="token">');
      return;
    }
    if (request.url === '/code') {
      response.writeHead(200, { 'content-type': 'text/html' });
      response.end('<!doctype html><pre><code class="language-js"><div>function f() {<br></div><div><br></div><div>  return 1;<br></div><div>}</div></code></pre><pre>plain\n  indented</pre>');
      return;
    }
    if (request.url === '/busy') {
      response.writeHead(200, { 'content-type': 'text/html' });
      response.end('<!doctype html><p>Busy page</p><label><input type="checkbox" id="c">Ticked</label><script>document.getElementById("c").checked = true; setInterval(() => fetch("/inner"), 100)</script>');
      return;
    }
    if (request.url === '/inner') {
      response.writeHead(200, { 'content-type': 'text/html' });
      response.end('<!doctype html><h2>Framed content</h2>');
      return;
    }
    const page = request.url === '/two' ? 'Two' : 'One';
    response.writeHead(200, { 'content-type': 'text/html' });
    response.end(`<!doctype html><link rel="stylesheet" href="/style.css"><button class="toggle" aria-expanded="false" onclick="this.setAttribute('aria-expanded','true');document.querySelector('.panel').hidden=false">Open</button><div class="target">${page}</div><div class="panel" hidden>Ready</div>`);
  });
}

test('CLI captures and inspects a local prepared page', async (t) => {
  const { chromium } = require('playwright');
  try {
    const probe = await chromium.launch();
    await probe.close();
  } catch (error) {
    t.skip(`Chromium cannot launch in this environment: ${error.message.split('\n')[0]}`);
    return;
  }

  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'web-inspector-browser-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const server = fixtureServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  t.after(async () => { try { await run(['engine-shutdown']); } catch {} });
  const base = `http://127.0.0.1:${server.address().port}`;

  const actionsPath = path.join(root, 'actions.json');
  fs.writeFileSync(actionsPath, JSON.stringify({
    actions: [{ selector: '.toggle[aria-expanded="false"]', action: 'click', waitFor: '.panel:not([hidden])' }],
  }));

  const dom = await run([
    'dom-inspector', '--url', `${base}/one`, '--selector', '.target', '--selector', '.panel:not([hidden])',
    '--props', 'color', '--actions', actionsPath,
  ]);
  assert.equal(dom.output.url, `${base}/one`);
  assert.equal(dom.output.results[0].nodes[0].styles.color, 'rgb(10, 20, 30)');
  assert.equal(dom.output.results[1].matched, 1);

  const read = await run(['read', '--url', `${base}/one`]);
  assert.equal(read.output.command, 'read');
  assert.match(read.output.markdown, /Open/);
  assert.match(read.output.markdown, /One/);
  assert.match(read.output.markdown, /Ready/);

  // Collapsed and hidden content is read; closed dialogs, skipped hidden content and hidden inputs are not.
  const hidden = await run(['read', '--url', `${base}/hidden`]);
  assert.equal(hidden.output.markdown, 'Question\n\nCollapsed answer\n\nInactive tab\n\nInvisible note\n\nVisible decoration');

  const framed = await run(['read', '--url', `${base}/framed`]);
  assert.equal(framed.output.markdown, 'Brand Notice\n\nHost\n\n## Framed content');

  const form = await run(['read', '--url', `${base}/form`]);
  assert.equal(form.output.markdown, FORM_MARKDOWN.replaceAll('](/', `](${base}/`));

  // Highlighted lines drawn as blocks ending in <br> keep one line break each.
  const code = await run(['read', '--url', `${base}/code`]);
  assert.equal(code.output.markdown, '```js\nfunction f() {\n\n  return 1;\n}\n```\n\n```\nplain\n  indented\n```');

  // A page that never goes network-idle is still read instead of timing out.
  const busy = await run(['read', '--url', `${base}/busy`]);
  assert.equal(busy.output.markdown, 'Busy page\n\n[x] Ticked');

  const screenshotPath = path.join(root, 'target.png');
  const screenshot = await run(['screenshot', '--url', `${base}/one`, '--out', screenshotPath, '--selector', '.target']);
  assert.equal(screenshot.output.command, 'screenshot');
  assert.ok(screenshot.output.width >= 120);
  assert.equal(fs.existsSync(screenshotPath), true);

  const image = path.join(root, 'color.svg');
  fs.writeFileSync(image, '<svg xmlns="http://www.w3.org/2000/svg" width="2" height="2"><rect width="2" height="2" fill="#ff0000"/></svg>');
  const points = path.join(root, 'points.json');
  fs.writeFileSync(points, JSON.stringify({ points: [{ x: 1, y: 1 }] }));
  const colors = await run(['color-picker', '--image', image, '--points', points]);
  assert.equal(colors.output.command, 'color-picker');
  assert.equal(colors.output.results[0].hex, '#ff0000');

  const archive = path.join(root, 'archive');
  const capture = await run([
    'capture-html', '--url', `${base}/one`, '--url', `${base}/two`, '--out', archive, '--screenshots',
  ]);
  assert.equal(capture.output.pages.length, 2);
  for (const name of ['page1.html', 'page1.png', 'page2.html', 'page2.png']) {
    assert.equal(fs.existsSync(path.join(archive, name)), true, name);
  }
  assert.equal(fs.readdirSync(path.join(archive, 'css')).length, 1);
});
