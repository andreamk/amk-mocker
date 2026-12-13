'use strict';

const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const SKILL_DIR = path.resolve(__dirname, '..');
const CLI = path.join(SKILL_DIR, 'bin', 'mocker.js');

function run(command, args) {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const result = spawnSync(process.execPath, [CLI, command, ...args], {
    cwd: SKILL_DIR,
    encoding: 'utf8',
    env,
  });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr || result.stdout);
  return JSON.parse(result.stdout);
}

function blankSpec(destination, pages) {
  return {
    operation: 'new',
    destination,
    descriptor: {
      slug: 'blank-test',
      created_at: '2026-01-01T00:00:00Z',
      intent: 'Test a blank mockup project.',
      pages,
      references: [],
      capture: false,
      with_js: false,
      notes: '',
    },
    capture: {
      enabled: false,
      urls: [],
      with_js: false,
    },
  };
}

function withTempDir(runTest) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'skill_amk-mocker_'));
  try {
    runTest(root);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

test('blank project creates one valid master page per descriptor entry', () => {
  withTempDir((root) => {
    const destination = path.join(root, 'mock');
    const specPath = path.join(root, 'spec.json');
    fs.writeFileSync(specPath, JSON.stringify(blankSpec(destination, [
      { url: '', description: 'Home & Work' },
      { description: 'Journal' },
    ])));

    const result = run('create-project', ['--spec', specPath]);
    assert.equal(result.captured.length, 0);
    assert.equal(result.created.length, 2);

    const page1 = fs.readFileSync(path.join(destination, 'master', 'page1.html'), 'utf8');
    const page2 = fs.readFileSync(path.join(destination, 'master', 'page2.html'), 'utf8');
    assert.match(page1, /<!DOCTYPE html>/);
    assert.match(page1, /<title>Home &amp; Work<\/title>/);
    assert.match(page2, /<title>Journal<\/title>/);

    const descriptor = JSON.parse(fs.readFileSync(path.join(destination, 'descriptor.json'), 'utf8'));
    assert.deepEqual(descriptor.pages, [
      { url: '', description: 'Home & Work' },
      { url: '', description: 'Journal' },
    ]);

    const variant = run('new-variant', ['--mock', destination]);
    assert.ok(variant.files.includes('page1.html'));
    assert.ok(variant.files.includes('page2.html'));
    assert.equal(
      fs.readFileSync(path.join(destination, 'v1', 'page1.html'), 'utf8'),
      page1
    );
  });
});

test('blank project with no declared pages defaults to page1', () => {
  withTempDir((root) => {
    const destination = path.join(root, 'mock');
    const specPath = path.join(root, 'spec.json');
    fs.writeFileSync(specPath, JSON.stringify(blankSpec(destination, [])));

    run('create-project', ['--spec', specPath]);

    const descriptor = JSON.parse(fs.readFileSync(path.join(destination, 'descriptor.json'), 'utf8'));
    assert.deepEqual(descriptor.pages, [{ url: '', description: 'Page 1' }]);
    assert.match(
      fs.readFileSync(path.join(destination, 'master', 'page1.html'), 'utf8'),
      /<title>Page 1<\/title>/
    );
  });
});

test('a master fork starts at v1 with all pages, empty overrides and no source edits', () => {
  withTempDir((root) => {
    const source = path.join(root, 'original');
    const destination = path.join(root, 'fork');
    const spec = path.join(root, 'spec.json');
    const pages = [{ description: 'Home' }, { description: 'News' }];
    fs.writeFileSync(spec, JSON.stringify(blankSpec(source, pages)));
    run('create-project', ['--spec', spec]);
    assert.equal(run('project-info', ['--mock', source]).top.variant, 'master');
    const variant = run('new-variant', ['--mock', source]);
    fs.writeFileSync(path.join(variant.path, 'page1.html'), 'different variant');
    fs.writeFileSync(spec, JSON.stringify({
      operation: 'fork',
      destination,
      descriptor: blankSpec(source, pages).descriptor,
      source: { mock: source, variant: 'master' },
    }));

    const originals = ['page1.html', 'page2.html'].map(page => [page, fs.readFileSync(path.join(source, 'master', page))]);
    const result = run('create-project', ['--spec', spec]);
    const top = run('project-info', ['--mock', destination]).top;
    assert.equal(top.variant, 'v1');
    assert.deepEqual(result.fork.v1Files.sort(), variant.files.sort());
    for (const [page, original] of originals) {
      assert.deepEqual(fs.readFileSync(path.join(source, 'master', page)), original);
      assert.deepEqual(fs.readFileSync(path.join(destination, 'master', page)), original);
      assert.deepEqual(fs.readFileSync(path.join(top.path, page)), original);
    }
    for (const file of ['css/overrides.css', 'js/overrides.js']) {
      assert.equal(fs.readFileSync(path.join(top.path, file), 'utf8'), '');
    }
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(top.path, 'change.json'))).changes, []);
    assert.equal(fs.readFileSync(path.join(variant.path, 'page1.html'), 'utf8'), 'different variant');
  });
});

test('project-info resolves the highest numeric variant', () => {
  withTempDir((root) => {
    fs.writeFileSync(path.join(root, 'descriptor.json'), '{}');
    for (const dir of ['master', 'v9', 'v10', 'v2', 'v11-preview']) fs.mkdirSync(path.join(root, dir));
    const top = run('project-info', ['--mock', root]).top;
    assert.equal(top.variant, 'v10');
    assert.equal(top.path, path.join(root, 'v10'));
  });
});

test('folder discovery distinguishes missing, empty, single, multiple and direct mockup paths', () => {
  withTempDir((root) => {
    const folder = path.join(root, 'My mockups');
    const inspect = dir => run('project-info', ['--folder', dir]);
    assert.deepEqual(inspect(folder), { kind: 'missing', mockups_root: folder });
    assert.equal(fs.existsSync(folder), false);

    fs.mkdirSync(folder);
    assert.deepEqual(inspect(folder), { kind: 'root', mockups_root: folder, folders: [] });
    const first = '20261213-1200_home';
    const second = '20261213-1230_checkout';
    const add = name => {
      const dir = path.join(folder, name);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'descriptor.json'), '{}');
    };
    add(first);
    add('unsupported name');
    assert.throws(() => inspect(path.join(folder, 'unsupported name')), /folder name/);
    for (const dir of [folder, path.join(folder, first)]) {
      assert.deepEqual(run('project-info', ['--folder', dir, '--root-only']), { kind: 'root', mockups_root: folder });
    }
    add(path.join('other', 'nested'));
    assert.deepEqual(inspect(folder).folders, [first]);
    add(second);
    assert.deepEqual(inspect(folder).folders, [second, first]);
    const project = path.join(folder, first);
    assert.deepEqual(inspect(path.relative(SKILL_DIR, project)), {
      kind: 'mockup', mockups_root: folder, mockup_dir: project, folder: first,
    });
  });
});

test('folder discovery rejects files and missing arguments', () => {
  for (const args of [[], [' '], [CLI]]) {
    const result = spawnSync(process.execPath, [CLI, 'project-info', '--folder', ...args], { encoding: 'utf8' });
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /folder/);
  }
});
