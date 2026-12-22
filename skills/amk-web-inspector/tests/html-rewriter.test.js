'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const cheerio = require('cheerio');
const { HtmlRewriter } = require('../bin/lib/capture/html/html-rewriter');

test('rewrites only web assets and preserves inline images and fragments', () => {
  const lookups = [];
  const assets = {
    localFor(url) {
      lookups.push(url);
      return url === 'https://example.org/img.png' ? 'img/local.png' : undefined;
    },
  };
  const html = '<link rel="stylesheet" href="http://example.org/site.css">' +
    '<img id="local" src="/img.png"><img id="fragment" src="#icon">' +
    '<img id="inline" src="data:image/png;base64,AAAA">' +
    '<img id="other" src="custom:other"><script src="custom:asset"></script>';
  const $ = cheerio.load(new HtmlRewriter(html, 'https://example.org/', assets, cheerio, { withJs: true }).render());
  assert.deepEqual(lookups, ['http://example.org/site.css', 'https://example.org/img.png']);
  assert.equal($('link').attr('href'), 'http://example.org/site.css');
  assert.equal($('#local').attr('src'), './img/local.png');
  assert.equal($('#inline').attr('src'), 'data:image/png;base64,AAAA');
  assert.equal($('#fragment').attr('src'), '#icon');
  assert.equal($('#other').attr('src'), undefined);
  assert.equal($('script').attr('src'), undefined);
});
