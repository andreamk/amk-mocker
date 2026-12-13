'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');

const { PageSession } = require('../bin/lib/engine/page-session');

function fakeBrowser() {
  const calls = [];
  return {
    calls,
    browser: {
      version() { return '141.0.7390.37'; },
      async newContext(options) {
        calls.push(options);
        return {
          async newPage() { return {}; },
          async close() {},
        };
      },
    },
  };
}

test('recognizes only HTTPS hosts under the reserved .test domain', () => {
  assert.equal(PageSession.shouldIgnoreHttpsErrors('https://wp.personalwp.test'), true);
  assert.equal(PageSession.shouldIgnoreHttpsErrors('http://wp.personalwp.test'), false);
  assert.equal(PageSession.shouldIgnoreHttpsErrors('https://wordpress.org'), false);
  assert.equal(PageSession.shouldIgnoreHttpsErrors('https://personalwp.test.example.org'), false);
  assert.equal(PageSession.shouldIgnoreHttpsErrors('not a URL'), false);
});

test('ignores certificate errors for a local .test browser context', async () => {
  const fake = fakeBrowser();
  const session = new PageSession(fake.browser);
  await session.prepare('https://wp.personalwp.test');
  assert.equal(fake.calls.length, 1);
  assert.equal(fake.calls[0].ignoreHTTPSErrors, true);
  await session.close();
});

test('keeps certificate verification enabled for external browser contexts', async () => {
  const fake = fakeBrowser();
  const session = new PageSession(fake.browser);
  await session.prepare('https://wordpress.org');
  assert.equal(fake.calls.length, 1);
  assert.equal(Object.hasOwn(fake.calls[0], 'ignoreHTTPSErrors'), false);
  await session.close();
});

test('presents a regular desktop Chrome user agent instead of HeadlessChrome', async () => {
  const fake = fakeBrowser();
  const session = new PageSession(fake.browser);
  await session.prepare('https://wordpress.org');
  assert.equal(
    fake.calls[0].userAgent,
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36',
  );
  assert.doesNotMatch(fake.calls[0].userAgent, /Headless/);
  await session.close();
});
