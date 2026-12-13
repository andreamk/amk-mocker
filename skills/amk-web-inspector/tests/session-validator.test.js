'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { SessionValidator } = require('../bin/lib/auth/session-validator');

const AREA = {
  prefix: 'site.test/wp-admin',
  authSelector: null,
};

test('login save validation rejects an empty protected target', async () => {
  const page = {
    url: () => 'http://site.test/wp-admin/admin.php',
    evaluate: async () => false,
  };

  const result = await SessionValidator.check(page, AREA, {
    requireContent: true,
    overlayId: '__overlay__',
  });

  assert.equal(result.valid, false);
  assert.match(result.reason, /empty page/);
});

test('login save validation accepts a populated protected target', async () => {
  const page = {
    url: () => 'http://site.test/wp-admin/admin.php?page=plugin',
    evaluate: async () => true,
  };

  const result = await SessionValidator.check(page, AREA, { requireContent: true });

  assert.equal(result.valid, true);
});

test('validation rejects a redirect to another page inside the protected area', async () => {
  const page = {
    url: () => 'http://site.test/wp-admin/index.php',
  };

  const result = await SessionValidator.check(page, AREA, {
    expectedUrl: 'http://site.test/wp-admin/admin.php?page=plugin',
  });

  assert.equal(result.valid, false);
  assert.match(result.reason, /did not reach the requested page/);
});

test('target validation accepts extra response parameters', async () => {
  const page = {
    url: () => 'http://site.test/wp-admin/admin.php?notice=1&page=plugin',
  };

  const result = await SessionValidator.check(page, AREA, {
    expectedUrl: 'http://site.test/wp-admin/admin.php?page=plugin',
  });

  assert.equal(result.valid, true);
});
