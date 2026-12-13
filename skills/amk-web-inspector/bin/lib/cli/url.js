'use strict';

const { UsageError } = require('./exit-codes');

function requireHttpUrl(value, label) {
  let parsed;
  try { parsed = new URL(value); }
  catch { throw new UsageError(`Invalid ${label}: ${value}`); }
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new UsageError(`Invalid ${label}: expected an HTTP(S) URL, got ${value}`);
  }
  if (parsed.username || parsed.password) {
    throw new UsageError(`Invalid ${label}: credentials must not be embedded in URLs.`);
  }
  return value;
}

module.exports = { requireHttpUrl };
