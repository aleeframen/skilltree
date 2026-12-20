import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { scan, list, fastScan, eligible } from '../lib/catalog.mjs';

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'catalog test-'));
  const db = new DatabaseSync(':memory:');
  t.after(() => {
    db.close();
    rmSync(root, { recursive: true, force: true });
  });
  function add(dir, header, body = '') {
    const path = join(root, dir, 'SKILL.md');
    mkdirSync(dirname(path), {recursive: true});
    writeFileSync(path, '\uFEFF---\r\n' + header.replaceAll('\n', '\r\n') + '\r\n---\r\n' + body);
    return dirname(path);
  }
  return { root, db, add };
}

test('bulk scan also accepts overlapping single roots and preserves namesakes', t => {
  const {root, db, add} = fixture(t);
  const one = add('first', "name: 'demo'\ndescription: >-\n  Test React\n  components.");
  add('first/examples/second', 'name: nested\ndescription: not a separate skill');
  add('bundle/demo', 'name: "demo"\ndescription: "Visual # audit"');
  add('bundle/third', "description: 'It''s a test.'");
  assert.equal(scan(db, [one]).added, 1);
  assert.equal(list(db)[0].description, 'Test React components.');
  const result = scan(db, [root, one, root]);
  assert.equal(result.total, 3);
  assert.equal(result.duplicates, 1);
  assert.equal(result.unchanged, 1);
  assert.deepEqual(list(db).map(s => s.description).sort(), ["It's a test.", 'Test React components.', 'Visual # audit']);
});

test('incremental refresh, invalidation and rollback on missing root', t => {
  const {root, db, add} = fixture(t);
  const one = add('one', 'name: first\ndescription: one');
  add('two', 'name: second\ndescription: two');
  assert.equal(scan(db, [root]).added, 2);
  assert.equal(scan(db, [root]).unchanged, 2);
  add('one', 'name: first\ndescription: updated');
  assert.equal(scan(db, [root]).updated, 1);
  assert.equal(scan(db, [root], {revision: 2}).updated, 2);
  rmSync(join(one, 'SKILL.md'));
  assert.throws(() => scan(db, [join(root, 'missing')]));
  assert.equal(list(db).length, 2);
  assert.equal(scan(db, [root]).removed, 1);
  assert.deepEqual(list(db).map(s => s.name), ['second']);
});

test('respect explicit-only policies and reject unusable metadata', t => {
  const {root, db, add} = fixture(t);
  add('bad', 'name: bad');
  add('adapter', 'name: skilltree-router\ndescription: route');
  add('manual', 'disable-model-invocation: true\ndescription: run manually');
  const dir = add('example', 'description: |\n  Sample tool');
  const initial = scan(db, [root]);
  assert.equal(initial.total, 1);
  assert.equal(initial.excluded, 2);
  assert.equal(initial.warnings.length, 1);
  mkdirSync(join(dir, 'agents'));
  writeFileSync(join(dir, 'agents', 'openai.yaml'), 'policy:\n  allow_implicit_invocation: false');
  assert.equal(scan(db, [root]).removed, 1);
  assert.deepEqual(list(db), []);
});

test('snapshot survives reopen, expires, and tracks explicit scans and configuration', t => {
  const {root, add} = fixture(t);
  const file = join(root, 'index.sqlite');
  const first = new DatabaseSync(file);
  const one = add('one', 'description: sample');
  try {
    assert.equal(fastScan(first, [root]).cached, false);
  } finally { first.close(); }
  const db = new DatabaseSync(file);
  try {
    add('two', 'description: sample');
    const hit = fastScan(db, [root]);
    assert.equal(hit.cached, true);
    assert.equal(hit.added, 0);
    assert.equal(hit.unchanged, 1);
    assert.equal(fastScan(db, [root], {}, 0).added, 1);
    assert.equal(fastScan(db, [one]).removed, 1);
    assert.equal(fastScan(db, [one], {revision: 3}).updated, 1);
    assert.equal(scan(db, [root]).total, 2);
    assert.equal(fastScan(db, [root]).cached, true);
  } finally { db.close(); }
});

test('shortlisted paths recheck metadata, host policy, symlinks and deletions', t => {
  const {root, db, add} = fixture(t);
  const dir = add('one', 'description: sample');
  fastScan(db, [root]);
  const [{path}] = list(db);
  assert.equal(eligible(path), true);
  try {
    symlinkSync(dir, join(root, 'alias'), process.platform === 'win32' ? 'junction' : 'dir');
    assert.equal(eligible(join(root, 'alias', 'SKILL.md')), false);
  } catch (error) {
    if (error.code !== 'EPERM') throw error;
    t.diagnostic('Host forbids creating test symlinks. Continuing policy checks.');
  }
  add('one', 'description: sample\ndisable-model-invocation: true');
  assert.equal(fastScan(db, [root]).cached, true);
  assert.equal(eligible(path), false);
  add('one', 'name: broken');
  assert.equal(eligible(path), false);
  add('one', 'description: sample');
  mkdirSync(join(dir, 'agents'));
  writeFileSync(join(dir, 'agents', 'openai.yaml'), 'policy: {allow_implicit_invocation: false}');
  assert.equal(eligible(path), false);
  rmSync(join(dir, 'agents', 'openai.yaml'));
  assert.equal(eligible(path), true);
  rmSync(path);
  assert.equal(eligible(path), false);
});
