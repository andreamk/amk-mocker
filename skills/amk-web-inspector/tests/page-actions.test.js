'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const { PageActions } = require('../bin/lib/capture/page-actions');
const { UsageError } = require('../bin/lib/cli/exit-codes');

function writeFixture(t, value) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'web-inspector-actions-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const file = path.join(root, 'actions.json');
  fs.writeFileSync(file, JSON.stringify(value));
  return file;
}

test('parses idempotent click actions', (t) => {
  const file = writeFixture(t, {
    actions: [{ selector: '[aria-expanded="false"]', action: 'click', waitFor: '[aria-expanded="true"]' }],
  });
  assert.deepEqual(PageActions.parseActionsFile(file), [
    { selector: '[aria-expanded="false"]', action: 'click', waitFor: '[aria-expanded="true"]' },
  ]);
});

test('rejects unsupported actions and empty wait selectors', (t) => {
  const unsupported = writeFixture(t, { actions: [{ selector: 'input', action: 'fill' }] });
  assert.throws(() => PageActions.parseActionsFile(unsupported), UsageError);

  const emptyWait = writeFixture(t, { actions: [{ selector: 'button', action: 'click', waitFor: '' }] });
  assert.throws(() => PageActions.parseActionsFile(emptyWait), /non-empty string/);
});
