'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

function isolatedSkill(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'skill_amk-web-inspector_'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.cpSync(path.resolve(__dirname, '../bin'), path.join(root, 'bin'), { recursive: true });
  const deps = path.resolve(__dirname, '../node_modules');
  if (fs.existsSync(deps)) fs.symlinkSync(deps, path.join(root, 'node_modules'), 'junction');
  return root;
}

module.exports = { isolatedSkill };
