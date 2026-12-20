import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classify } from '../lib/classify.mjs';
import { buildRouter } from '../lib/rank.mjs';

function row(name, description = '') {
  return {name, path: '/' + name + '/SKILL.md', description, groups: classify({name,description})};
}
const rows = [
  row('python-testing', 'Check Python applications using pytest'),
  row('react-ui', 'Design components with React'),
  row('brainstorming', 'Explore creative alternatives'),
  row('react-testing', 'Check components in JavaScript'),
  row('loki-mode', 'Plan coordinated multi-agent workflows')
];
const route = buildRouter(rows);

test('strict mode requires name evidence and honors a configured default', () => {
  const conservative = buildRouter(rows,{strict:true});
  assert.ok(route('explore creative alternatives').length);
  assert.deepEqual(conservative('explore creative alternatives'), []);
  assert.equal(conservative('loki-mode')[0].name,'loki-mode');
  assert.equal(conservative('python pytest')[0].name,'python-testing');
  assert.deepEqual(route('2 + 3'),[]);
});

test('multi-label defaults and unknown fallback', () => {
  for (const [name, labels] of Object.entries({
    'python-testing':['Python', 'Testing'], 'roblox-luau':['Game Development','Roblox'],
    'react-best-practices':['Frontend','React'], 'docker-deployment':['Containers','Deployment'],
    'postgres-optimization':['PostgreSQL','Databases'], 'loki-mode':['Multi-Agent'],
    brainstorming:['Planning'], quux:['Uncategorized'],
  })) {
    for (const label of labels) assert.ok(classify({name}).includes(label), name);
  }
  assert.deepEqual(classify({name: 'quux', body: '# Rust'}), ['Rust']);
  assert.deepEqual(classify({name: 'quux', description: 'Python', body: '# Rust'}), ['Python']);
});

test('custom vocabulary, path takes precedence over name, malformed labels fail closed', () => {
  const item = row('quux');
  const config = {categories:{Special:['quux']}};
  assert.deepEqual(classify(item,config), ['Special']);
  config.overrides = {quux:['A'], [item.path]:['B','B']};
  assert.deepEqual(classify(item,config), ['B']);
  assert.throws(() => classify(item,{overrides:{quux:[]}}), TypeError);
  assert.deepEqual(classify({name:'constructor'}), ['Uncategorized']);
});

test('explicit names and ambiguous duplicate names', () => {
  assert.equal(route('$Loki-mode')[0].name, 'loki-mode');
  const duplicate = {...rows[4], path: '/other/SKILL.md'};
  assert.equal(buildRouter([...rows,duplicate])('loki-mode').length, 2);
  assert.equal(route('React testing')[0].name, 'react-testing');
});

test('offline alias expansion and configurable concepts', () => {
  assert.deepEqual(route('ideation', {mode:'keyword'}), []);
  for (const mode of ['semantic','hybrid']) {
    const [hit] = route('ideation',{mode});
    assert.equal(hit.name,'brainstorming');
    assert.ok(hit.reasons.some(r => r.startsWith('alias:')));
  }
  const custom = buildRouter(rows, {aliases:{brainstorming:['whiteboard']}});
  assert.equal(custom('whiteboard')[0].name,'brainstorming');
});

test('only relevant candidates may get a project boost', () => {
  const opts = {projectGroups:['Python'], limit:1};
  assert.equal(route('testing', opts)[0].name,'python-testing');
  assert.equal(route('design react components',opts)[0].name,'react-ui');
  assert.deepEqual(route('tomorrow weather forecast',opts),[]);
  assert.deepEqual(route('',opts),[]);
  assert.deepEqual(buildRouter([])('react'),[]);
  assert.deepEqual(route('testing',{limit:0}),[]);
  assert.throws(() => route('abc',{mode:'bogus'}), RangeError);
  assert.throws(() => route('abc',{limit:-1}), RangeError);
});

test('adaptive prioritizes inferred groups, retaining a global fallback', () => {
  const local = buildRouter([
    {...row('archive-linter', 'python archive lint'), groups:['Other']},
    row('python-parser', 'parse an archive'),
  ]);
  const opts = {mode:'adaptive'};
  const [first,second] = local('python archive', opts);
  assert.equal(first.name,'python-parser');
  assert.ok(first.reasons.includes('category:Python'));
  assert.equal(second.name,'archive-linter');
  assert.ok(second.reasons.includes('fallback:global'));
  assert.ok(first.confidence >= 0.55 && first.confidence <= 1);
  assert.equal(local('archive lint',opts)[0].name,'archive-linter');
});

test('adaptive abstains on sparse evidence, honors threshold and exact names', () => {
  const opts = {mode:'adaptive'};
  assert.deepEqual(route('creative', opts), []);
  assert.deepEqual(route('react tomorrow weather forecast', opts), []);
  assert.equal(route('ideation',opts)[0].name,'brainstorming');
  assert.deepEqual(route('ideation',{...opts,minConfidence:1}),[]);
  assert.equal(route('$brainstorming',{...opts,minConfidence:1})[0].confidence,1);
  assert.throws(() => route('testing',{...opts,minConfidence:1.2}), RangeError);
  assert.equal(route('testing',{...opts,projectGroups:['Python']})[0].name,'python-testing');
});
