// Live client usage counters. Cached input and reasoning output are subsets.
const CONDITIONS = ['native', 'routed', 'both', 'baseline'];
const DRAWS = 4000;
const SEED = 0x51a117;
const METRICS = ['meanTokens', 'meanMs', 'successRate', 'tokensPerSuccess',
  'invocationRate', 'meanTools', 'meanUncachedInput'];

function validate(t, index) {
  const fail = field => { throw new TypeError('Invalid ' + field + ' at trial ' + index); };
  if (!CONDITIONS.includes(t?.condition)) fail('condition');
  if (typeof t.task !== 'string' || !t.task.trim()) fail('task');
  for (const key of ['repeat','input','output','cached','reasoning','tools']) {
    if (['cached','reasoning','tools'].includes(key) && t[key] == null) continue;
    if (!Number.isSafeInteger(t[key]) || t[key] < 0) fail(key);
  }
  if (t.cached > t.input) fail('cached');
  if (t.reasoning > t.output) fail('reasoning');
  if (!Number.isFinite(t.ms) || t.ms < 0) fail('ms');
  if (typeof t.success !== 'boolean') fail('success');
  if (t.invoked != null && typeof t.invoked !== 'boolean') fail('invoked');
}

// Linear interpolation between neighboring order statistics (type 7).
function quantile(sorted, p) {
  const position = (sorted.length - 1) * p;
  const i = Math.floor(position);
  return sorted[i] + (position - i) * (sorted[Math.ceil(position)] - sorted[i]);
}

function total(rows, key) {
  let sum = 0;
  for (const row of rows) {
    if (row[key] == null) return null;
    sum += Number(row[key]);
    if (!Number.isSafeInteger(sum)) throw new RangeError('Total exceeds safe range for ' + key);
  }
  return sum;
}

function empty() {
  return {trials:0, successes:0, totalTokens:0, ms:0, invoked:0, tools:0, uncachedInput:0};
}

function add(target, stats) {
  target.trials += stats.trials;
  target.successes += stats.successes;
  target.totalTokens += stats.totalTokens;
  target.ms += stats.ms;
  for (const k of ['invoked','tools','uncachedInput']) {
    target[k] = target[k] == null || stats[k] == null ? null : target[k] + stats[k];
  }
}

function aggregate(rows) {
  const sums = empty();
  for (const t of rows) add(sums, {
    trials:1, successes:Number(t.success), totalTokens:t.input + t.output, ms:t.ms,
    tools:t.tools, invoked:t.invoked == null ? null : Number(t.invoked),
    uncachedInput:t.cached == null ? null : t.input - t.cached,
  });
  if (!Number.isSafeInteger(sums.totalTokens) || !Number.isFinite(sums.ms))
    throw new RangeError('Totals exceed safe range');
  return sums;
}

function rates(s) {
  const average = value => value == null ? null : value / s.trials;
  return {
    meanTokens:average(s.totalTokens), meanMs:average(s.ms),
    successRate:average(s.successes), invocationRate:average(s.invoked),
    meanTools:average(s.tools), meanUncachedInput:average(s.uncachedInput),
    tokensPerSuccess:s.successes ? s.totalTokens / s.successes : null,
  };
}

function describe(rows) {
  const sums = aggregate(rows);
  const latency = rows.map(t => t.ms).sort((a,b) => a-b);
  return {...sums, ...rates(sums), input:total(rows,'input'), output:total(rows,'output'),
    cached:total(rows,'cached'), reasoning:total(rows,'reasoning'),
    p50Ms:quantile(latency,0.5), p95Ms:quantile(latency,0.95)};
}

function difference(a,b,key) {
  return a[key] == null || b[key] == null ? null : a[key] - b[key];
}

function compare(condition, native, groups, summaries) {
  const clusters = groups.map(keys => [
    aggregate(keys.map(k => condition.get(k))), aggregate(keys.map(k => native.get(k)))
  ]);
  const samples = Object.fromEntries(METRICS.map(k => [k, []]));
  let state = SEED;
  // One draw selects a whole task, including its repeats in both arms.
  // This preserves pairing and the observed trial weighting.
  if (clusters.length > 1) for (let b=0; b<DRAWS; b++) {
    const a = empty(), n = empty();
    for (let i=0; i<clusters.length; i++) {
      state ^= state << 13;
      state ^= state >>> 17;
      state ^= state << 5;
      const [left,right] = clusters[Math.floor((state >>> 0) / 2**32 * clusters.length)];
      add(a,left);
      add(n,right);
    }
    const x = rates(a), y = rates(n);
    for (const key of METRICS) {
      const delta = difference(x,y,key);
      if (delta != null) samples[key].push(delta);
    }
  }
  const result = {pairs:native.size, tasks:clusters.length};
  for (const key of METRICS) {
    const estimate = difference(...summaries,key);
    const values = samples[key].sort((a,b) => a-b);
    // Do not discard failed draws to produce a conditional interval.
    const ci95 = estimate != null && values.length === DRAWS
      ? [quantile(values,0.025), quantile(values,0.975)] : null;
    result[key] = {estimate,ci95};
  }
  return result;
}

export function summarize(trials) {
  if (!Array.isArray(trials) || !trials.length) throw new TypeError('Expected nonempty trials');
  const arms = new Map();
  for (const [i,t] of trials.entries()) {
    validate(t,i);
    const key = JSON.stringify([t.task,t.repeat]);
    if (!arms.has(t.condition)) arms.set(t.condition,new Map());
    const arm = arms.get(t.condition);
    if (arm.has(key)) throw new Error('Duplicate trial for ' + t.condition + ' ' + key);
    arm.set(key,t);
  }
  const native = arms.get('native');
  if (!native || arms.size < 2) throw new Error('Unpaired trials require native and a comparison condition');
  const keys = [...native.keys()].sort();
  const groups = Object.values(Object.groupBy(keys,k => native.get(k).task));
  const byCondition = {}, paired = {};
  for (const id of CONDITIONS) {
    const arm = arms.get(id);
    if (!arm) continue;
    if (arm.size !== native.size || keys.some(key => !arm.has(key)))
      throw new Error('Unpaired task/repeat keys for ' + id + ' versus native');
    byCondition[id] = describe(keys.map(k => arm.get(k)));
    if (id !== 'native')
      paired[id] = compare(arm,native,groups,[byCondition[id],byCondition.native]);
  }
  return {byCondition,paired,method:{
    direction:'condition minus native', draws:DRAWS, seed:SEED,
    interval:'95% percentile paired bootstrap by task, keeping all repeats. Trial-weighted estimates.',
    percentiles:'Linear interpolation (type 7). Rates are fractions.',
    tokens:'Input plus output includes cached input and reasoning output. Failed attempts count towards tokens per success.',
    unavailable:'Null indicates missing data or undefined ratio. Intervals also require two tasks and all draws defined.',
  }};
}
