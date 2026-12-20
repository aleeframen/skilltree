import { lstatSync, readFileSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import { normalize } from './classify.mjs';

// Random indexing: project sparse document contexts into a fixed-dimensional
// space. Two words that co-occur in similar skill descriptions acquire similar
// vectors. No model download, network access or global process state.
const dimensions = 384;
const ignored = new Set(('a an the and or but in on at of to by is be are for from with without can ' +
  'could i we you my our your this that these those it its need would how do does should use using ' +
  'when what why where about have has was please help me make skill skills').split(' '));

function tokens(text) {
  return normalize(text).split(' ').filter(word => !ignored.has(word) && /\p{L}/u.test(word));
}

function unit(vector) {
  let square = 0;
  for (let i = 0; i < vector.length; i++) square += vector[i] * vector[i];
  if (!square) return null;
  const inverse = 1 / Math.sqrt(square);
  for (let i = 0; i < vector.length; i++) vector[i] *= inverse;
  return vector;
}

function cosine(a, b) {
  let dot = 0;
  for (let i = 0; i < a.length; i++) dot += a[i] * b[i];
  return Math.min(1, dot);
}

function features(row) {
  const weights = new Map();
  for (const word of tokens((row.groups ?? []).join(' '))) {
    if (word !== 'uncategorized') weights.set(word, 0.45);
  }
  for (const word of tokens(row.description)) weights.set(word, 1);
  for (const word of tokens(row.name)) weights.set(word, 2.8);
  return weights;
}

function learn(docs) {
  const table = new Map();
  // Dense random signs avoid false neighbors from sparse coordinate collisions.
  // Seeding from metadata
  // keeps projections stable across different skill paths and catalog orders.
  for (const {row, weights} of docs) {
    let state = 2166136261;
    for (const char of row.name + '\n' + (row.description ?? '')) {
      state = Math.imul(state ^ char.charCodeAt(0), 16777619);
    }
    const seed = new Int8Array(dimensions);
    for (let i=0; i<dimensions; i++) {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      seed[i] = state & 0x80000000 ? -1 : 1;
    }
    for (const [word, weight] of weights) {
      if (!table.has(word)) table.set(word, new Float32Array(dimensions));
      const vector = table.get(word);
      for (let i=0; i<dimensions; i++) vector[i] += weight * seed[i];
    }
  }
  for (const vector of table.values()) unit(vector);
  return table;
}

// Optional compact pretrained vectors. Parse only numeric text, never model
// code. A word2vec count/dimension header is optional. Limit memory up front.
function loadVectors(path) {
  if (typeof path !== 'string' || !isAbsolute(path)) throw Error('vectorFile must be an absolute path');
  const info = lstatSync(path);
  if (!info.isFile() || info.size > 32 * 1024 * 1024) throw Error('Expected a regular vector file up to 32 MiB');
  const table = new Map();
  let width;
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    if (!line.trim()) continue;
    if (!width && /^\d+\s+\d+$/.test(line.trim())) {
      width = Number(line.trim().split(/\s+/)[1]);
      continue;
    }
    if (line.length > 65536 || table.size >= 250000) throw Error('Vector file exceeds row limits');
    const [word, ...values] = line.trim().split(/\s+/);
    width ??= values.length;
    if (width < 2 || width > 2048 || values.length !== width) throw Error('Invalid vector dimensions');
    const vector = Float32Array.from(values, Number);
    if (!vector.every(Number.isFinite) || !unit(vector)) throw Error('Invalid vector values');
    table.set(normalize(word), vector);
  }
  if (!table.size) throw Error('Empty vector file');
  return table;
}

function encode(weights, table, idf) {
  let result;
  for (const [word, weight] of weights) {
    const vector = table.get(word);
    if (!vector) continue;
    result ??= new Float32Array(vector.length);
    const scale = weight * (idf.get(word) ?? 1);
    for (let i = 0; i < vector.length; i++) result[i] += scale * vector[i];
  }
  return result && unit(result);
}

export function buildVectorRouter(rows, config = {}) {
  const threshold = config.vectorThreshold ?? 0.25;
  if (!Number.isFinite(threshold) || threshold < 0 || threshold > 1)
    throw new RangeError('vectorThreshold must be between 0 and 1');
  const docs = rows.map(row => ({row, weights:features(row)}));
  const names = new Map();
  const idf = new Map();
  for (const {row, weights} of docs) {
    const name = normalize(row.name);
    if (!names.has(name)) names.set(name, []);
    names.get(name).push(row);
    for (const term of weights.keys()) idf.set(term, (idf.get(term) ?? 0) + 1);
  }
  for (const [word, count] of idf) idf.set(word, 1 + Math.log((1 + docs.length) / (1 + count)));
  const table = learn(docs);
  const external = config.vectorFile === undefined ? null : loadVectors(config.vectorFile);
  const index = docs.map(({row, weights}) => ({
    row, local:encode(weights, table, idf), pretrained:external && encode(weights, external, idf)
  }));
  return function route(query, {limit = 3} = {}) {
    if (!Number.isSafeInteger(limit) || limit < 0) throw new RangeError('Expected a nonnegative integer limit');
    if (!limit || !normalize(query)) return [];
    const exact = names.get(normalize(query));
    if (exact) return exact.slice(0,limit).map(row => ({...row, score:1, reasons:['exact name']}));
    const words = new Map(tokens(query).map(word => [word, 1]));
    const localQuery = encode(words, table, idf);
    const pretrainedQuery = external && encode(words, external, idf);
    if (!localQuery && !pretrainedQuery) return [];
    const matches = [];
    for (const {row, local, pretrained} of index) {
      const useLocal = localQuery && local;
      const useFile = pretrainedQuery && pretrained;
      if (!useLocal && !useFile) continue;
      const a = useLocal ? cosine(localQuery,local) : 0;
      const b = useFile ? cosine(pretrainedQuery,pretrained) : 0;
      const score = useLocal && useFile ? 0.6*a + 0.4*b : a+b;
      if (score <= 0 || score < threshold) continue;
      const reasons = [];
      if (useLocal) reasons.push('random-index cosine ' + a.toFixed(4));
      if (useFile) reasons.push('pretrained cosine ' + b.toFixed(4));
      matches.push({...row, score:Number(score.toFixed(6)), reasons});
    }
    return matches.sort((a,b) => b.score - a.score || a.name.localeCompare(b.name)
      || String(a.path).localeCompare(String(b.path))).slice(0,limit);
  };
}
