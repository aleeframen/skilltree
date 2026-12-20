import { buildRouter } from '../lib/rank.mjs';
import { trials, controls } from './cases.mjs';
import { validation, negatives } from './validation.mjs';
import {panel as expandedPanel, unrelated} from './panel.mjs';
import {extras} from './extras.mjs';
import {buildVectorRouter} from '../lib/vectors.mjs';

const repeats = 3;
const ms = n => Number(n.toFixed(3));
const pct = (n, d) => d ? Number((100 * n / d).toFixed(1)) : null;
const words = s => new Set(s.toLowerCase().match(/[a-z0-9]{2,}/g) ?? []);
function nameOnly(rows) {
  const names = rows.map(row => ({ row, tokens: words(row.name) }));
  return query => {
    const q = words(query);
    const hits = [];
    for (const { row, tokens } of names) {
      let common = 0;
      for (const token of tokens) if (q.has(token)) common++;
      if (common) hits.push({name: row.name, score: common / (tokens.size + q.size - common)});
    }
    return hits.sort((a, b) => b.score - a.score).slice(0, 3);
  };
}

function measure(rows, prompts, negativesForRun = controls) {
  const start = performance.now();
  const route = buildRouter(rows);
  const buildMs = ms(performance.now() - start);
  const baseline = nameOnly(rows);
  const cases = [...prompts, ...negativesForRun.map(query => [query, null])];
  const results = {};
  const modes = ['nameOnly','keyword','semantic','hybrid','strict','adaptive'];
  if (negativesForRun === unrelated && prompts.length) modes.push('vector');
  for (const mode of modes) {
    const t0=performance.now();
    const ask = mode === 'nameOnly' ? baseline : mode==='vector' ? buildVectorRouter(rows) : query => route(query,
      {limit: 3, mode: mode === 'strict' ? 'hybrid' : mode, strict:mode === 'strict'});
    const vectorBuildMs=ms(performance.now()-t0);
    let top1 = 0, top3 = 0, falsePositives = 0;
    for (const [query, , ...answers] of cases) {
      const hits = ask(query).slice(0, 3);
      if (!answers.length) falsePositives += Number(hits.length > 0);
      else {
        top1 += Number(answers.includes(hits[0]?.name));
        top3 += Number(hits.some(hit => answers.includes(hit.name)));
      }
    }
    const durations = [];
    for (let i = 0; i < repeats; i++) {
      for (const [query] of cases) {
        const t = performance.now();
        ask(query);
        durations.push(performance.now() - t);
      }
    }
    durations.sort((a, b) => a - b);
    results[mode] = {
      ...(mode==='vector'?{vectorBuildMs}:{}),
      top1Pct: pct(top1, prompts.length), top3Pct: pct(top3, prompts.length),
      falsePositivePct: pct(falsePositives, negativesForRun.length),
      p95Ms: ms(durations[Math.ceil(durations.length * 0.95) - 1])
    };
  }
  return { size: rows.length, positives: prompts.length, buildMs, results };
}

function sample(rows) {
  const shuffled = [...rows].sort((a,b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
  let state = 117;
  for (let i = shuffled.length - 1; i > 0; i--) {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    const j = state % (i + 1);
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  const anchor = new Set(trials.slice(0, 8).map(([, , name]) => shuffled.find(row => row.name === name)));
  anchor.delete(undefined);
  return [...anchor, ...shuffled.filter(row => !anchor.has(row))];
}

export function benchmark(rows) {
  const present = new Map(rows.map(row => [row.name, row]));
  const available = trials.filter(([, , ...names]) => names.some(name => present.has(name)));
  const labels = trials.filter(([, group, name]) => group && present.has(name));
  const matches = labels.filter(([, group, name]) => present.get(name).groups.includes(group));
  const corpus = sample(rows);
  const scale = [];
  const panel = trials.slice(0, 8).filter(([, , name]) => present.has(name));
  if (panel.length) {
    for (const n of [10, 50, 100, 500, 1000, rows.length, 10000]) {
      if (n > rows.length && n !== 10000 || scale.some(s => s.size === n)) continue;
      while (corpus.length < n) {
        const i = corpus.length;
        corpus.push({name: 'fixture-' + i, path: 'fixture-' + i + '/SKILL.md',
          description: 'Synthetic inventory item ' + i + ' for sorting numbered warehouse bins.',
          groups: ['Fixtures']});
      }
      scale.push({...measure(corpus.slice(0, n), panel), synthetic: Math.max(0, n - rows.length)});
    }
  }
  return {
    schema: 2, runtime: process.version, platform: process.platform, repeats,
    expanded: {...measure(rows,[...expandedPanel,...extras].filter(([, , ...names]) => names.some(n=>present.has(n))), unrelated),
      negatives:unrelated.length, possiblePositives:expandedPanel.length+extras.length},
    negatives: controls.length, possiblePositives: trials.length,
    category: { matched: matches.length, tested: labels.length,
      possible: trials.filter(([, group]) => group).length,
      expectedLabelRecallPct: pct(matches.length, labels.length) },
    full: measure(rows, available),
    holdout: {...measure(rows, validation.filter(([, , ...names]) => names.some(name => present.has(name))), negatives),
      negatives: negatives.length, possiblePositives: validation.length},
    scale
  };
}
