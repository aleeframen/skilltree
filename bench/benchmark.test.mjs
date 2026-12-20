import { test } from 'node:test';
import assert from 'node:assert/strict';
import { benchmark } from './run.mjs';
import { trials, controls } from './cases.mjs';

test('fixed benchmark has disjoint prompts and unique primary targets', () => {
  const questions = [...controls, ...trials.map(t => t[0])];
  assert.equal(new Set(questions).size, questions.length);
  assert.equal(new Set(trials.map(t => t[2])).size, trials.length);
});

test('an unrelated collection has no positive accuracy estimate or leaked metadata', () => {
  const report = benchmark([{name:'unrelated-sentinel',path:'/private-location/SKILL.md',
    description:'Secret sentinel text',groups:['Secret group']}]);
  assert.equal(report.full.positives, 0);
  assert.equal(report.full.results.hybrid.top3Pct, null);
  assert.equal(report.category.expectedLabelRecallPct, null);
  assert.deepEqual(report.scale, []);
  assert.doesNotMatch(JSON.stringify(report), /private-location|sentinel|Secret/);
});

test('category recall counts only installed targets and handles incorrect labels', () => {
  const rows = trials.slice(-2).map(([, group, name], index) => ({
    name, path: name + '/SKILL.md', description: '', groups: index ? [group] : []
  }));
  const report = benchmark(rows);
  assert.equal(report.full.positives, 2);
  assert.equal(report.category.tested, 2);
  assert.equal(report.category.expectedLabelRecallPct, 50);
});
