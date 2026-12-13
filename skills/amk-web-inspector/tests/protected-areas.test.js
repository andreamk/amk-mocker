'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');

const { ProtectedAreas } = require('../bin/lib/config/protected-areas');

test('nested protected URLs use the broadest canonical boundary', () => {
  const areas = ProtectedAreas.setProtectedUrls([
    'http://site.test/wp-admin/',
    'http://site.test/wp-admin/admin.php',
  ]);
  const area = areas.protectingEntry('https://site.test/wp-admin/admin.php?page=plugin');
  assert.equal(area.url, 'http://site.test/wp-admin/');
  assert.equal(area.prefix, 'site.test/wp-admin');
});

test('a non-covered URL remains anonymous', () => {
  const areas = ProtectedAreas.setProtectedUrls(['http://site.test/private/']);
  assert.equal(areas.protectingEntry('http://site.test/public/'), null);
});
