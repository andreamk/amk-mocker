'use strict';

const path = require('node:path');

const INSPECTOR_CLI = path.resolve(__dirname, '..', '..', 'web-inspector.js');

const EXIT = Object.freeze({
  OK: 0,
  USAGE: 1,
  RUNTIME_MISSING: 2,
  CAPTURE_FAILED: 3,
  AUTH_REQUIRED: 4,
});

class InspectorError extends Error {
  constructor(message, exitCode, stderr) {
    super(message);
    this.name = 'InspectorError';
    this.exitCode = exitCode;
    this.stderr = stderr !== undefined ? stderr : message;
  }
}

class UsageError extends InspectorError {
  constructor(message, stderr) {
    super(message, EXIT.USAGE, stderr);
    this.name = 'UsageError';
  }
}

class RuntimeMissingError extends InspectorError {
  constructor(message, stderr) {
    super(message, EXIT.RUNTIME_MISSING, stderr);
    this.name = 'RuntimeMissingError';
  }
}

class CaptureError extends InspectorError {
  constructor(message, stderr) {
    super(message, EXIT.CAPTURE_FAILED, stderr);
    this.name = 'CaptureError';
  }
}

class AuthRequiredError extends InspectorError {
  constructor(area, targetUrl, reason = '') {
    const command = [
      `node ${shellQuote(INSPECTOR_CLI)} login`,
      `--url ${shellQuote(targetUrl)}`,
      `--scope-url ${shellQuote(area.url)}`,
    ].join(' ');
    const stderr = [
      `Protected area "${area.label}": no valid login session.`,
      reason ? `Reason: ${reason}` : '',
      `Run: ${command}`,
    ].filter(Boolean).join('\n');
    super(`Auth required for: ${area.label}`, EXIT.AUTH_REQUIRED, stderr);
    this.name = 'AuthRequiredError';
    this.area = area;
    this.targetUrl = targetUrl;
  }
}

function shellQuote(value) {
  return `'${String(value).replace(/'/g, `'\\''`)}'`;
}

class PageHttpError extends CaptureError {
  constructor(status, url) {
    super(
      `HTTP ${status}: ${url}`,
      `Page returned HTTP ${status}: ${url} (check the URL — not a selector/capture problem)`
    );
    this.name = 'PageHttpError';
    this.status = status;
    this.url = url;
  }
}

module.exports = {
  EXIT,
  InspectorError,
  UsageError,
  RuntimeMissingError,
  CaptureError,
  AuthRequiredError,
  PageHttpError,
};
