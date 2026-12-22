'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');

const { PageReader } = require('../bin/lib/capture/page-reader');

test('converts headings, emphasis and links to Markdown', () => {
  const markdown = PageReader.toMarkdown('<h1>Title</h1><p>Some <strong>bold</strong> <a href="https://example.org/x">link</a>.</p>');
  assert.equal(markdown, '# Title\n\nSome **bold** [link](https://example.org/x).');
});

test('renders tables as GFM tables with the first row as header', () => {
  const markdown = PageReader.toMarkdown('<table><tbody><tr><th>Name</th><th>Value</th></tr><tr><td>a|b</td><td><p>1</p></td></tr></tbody></table>');
  assert.equal(markdown, '| Name | Value |\n| --- | --- |\n| a\\|b | 1 |');
});

test('keeps link text on one line when the link wraps blocks', () => {
  const markdown = PageReader.toMarkdown('<a href="https://example.org/(x)"><div>Sign</div><div>in</div></a>');
  assert.equal(markdown, '[Sign in](https://example.org/\\(x\\))');
});

test('collapses runs of blank lines between blocks', () => {
  const markdown = PageReader.toMarkdown('<div><div><p>One</p></div></div><div><div><p>Two</p></div></div>');
  assert.equal(markdown, 'One\n\nTwo');
});

test('drops non-printable characters and the blank lines they leave', () => {
  const markdown = PageReader.toMarkdown('<div>Ti\u200Btle\u0007</div><div>\uE027</div><div>Notice</div>');
  assert.equal(markdown, 'Title\n\nNotice');
});

test('emits form-control text unescaped', () => {
  const markdown = PageReader.toMarkdown('<p><wi-field data-text="[x]">[x]</wi-field> Done_now</p>');
  assert.equal(markdown, '[x] Done\\_now');
});

test('escapes literal backslashes and parentheses in Markdown link destinations', () => {
  const html = String.raw`<a href="docs\(draft)">Draft</a>`;
  assert.equal(PageReader.toMarkdown(html), String.raw`[Draft](docs\\\(draft\))`);
});

test('preserves escaped Markdown and literal backslashes before table separators', () => {
  const html = String.raw`<table><tr><td>a\|b</td><td>c_d|e</td></tr></table>`;
  assert.equal(PageReader.toMarkdown(html), String.raw`| a\\\|b | c\_d\|e |
| --- | --- |`);
});

test('keeps an already escaped field separator inside a single table cell', () => {
  const html = String.raw`<table><tr><td><wi-field data-text="x\|y">x\|y</wi-field></td></tr></table>`;
  assert.equal(PageReader.toMarkdown(html), '| x\\|y |\n| --- |');
});
