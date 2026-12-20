import {test} from 'node:test';
import assert from 'node:assert/strict';
import {summarize} from '../bench/stats.mjs';

function trial(condition, task, extra={}) {
  return {condition,task,repeat:0,input:100,output:30,cached:40,reasoning:15,
    ms:100,tools:2,success:true,invoked:false,...extra};
}
const a = trial('native','a');
const b = trial('routed','a',{input:80});

test('cached and reasoning subtotals stay within totals, failures count toward cost', () => {
  const report = summarize([a,b,trial('native','b'),trial('routed','b',{success:false,ms:300,invoked:true})]);
  const r = report.byCondition.routed;
  assert.equal(r.totalTokens,240);
  assert.equal(r.uncachedInput,100);
  assert.equal(r.tokensPerSuccess,240);
  assert.equal(r.successRate,0.5);
  assert.equal(r.invocationRate,0.5);
  assert.equal(r.p50Ms,200);
  assert.equal(r.p95Ms,290);
  assert.deepEqual(report.paired.routed.tokensPerSuccess,{estimate:110,ci95:null});
  assert.deepEqual(report.paired.routed.successRate,{estimate:-0.5,ci95:[-1,0]});
});

test('paired bootstrap preserves repeats and the native pairing across all arms', () => {
  const rows = [];
  for (const task of ['one','two']) for (const repeat of [1,2]) {
    const input = task === 'one' ? 100 : 800;
    rows.push(trial('native',task,{repeat,input}));
    for (const condition of ['both','baseline','routed'])
      rows.push(trial(condition,task,{repeat,input:input + (repeat === 1 ? -30 : 10)}));
  }
  const result = summarize(rows);
  assert.deepEqual(result,summarize(rows.toReversed()));
  assert.equal(Object.keys(result.paired).length,3);
  for (const p of Object.values(result.paired)) {
    assert.equal(p.pairs,4);
    assert.equal(p.tasks,2);
    assert.deepEqual(p.meanTokens,{estimate:-10,ci95:[-10,-10]});
  }
});

test('missing metrics and single-cluster intervals are never reported as zero', () => {
  const report = summarize([a,{...b,success:false,cached:null,tools:null,reasoning:null,invoked:null}]);
  const r = report.byCondition.routed;
  for (const key of ['tokensPerSuccess','uncachedInput','invocationRate','tools','cached','reasoning'])
    assert.equal(r[key],null);
  assert.deepEqual(report.paired.routed.meanTokens,{estimate:-20,ci95:null});
  assert.deepEqual(report.paired.routed.invocationRate,{estimate:null,ci95:null});
});

test('invalid, duplicate or unmatched observations fail clearly', () => {
  assert.throws(() => summarize([]), /nonempty/);
  assert.throws(() => summarize([a,b,a]), /duplicate/i);
  assert.throws(() => summarize([a]), /unpaired/i);
  assert.throws(() => summarize([a,{...b,repeat:1}]), /unpaired/i);
  for (const patch of [{input:null},{ms:Infinity},{condition:'other'},{success:1},
    {cached:81},{reasoning:31},{tools:-1},{task:''},{repeat:1.5}])
    assert.throws(() => summarize([a,{...b,...patch}]), /invalid/i);
});
