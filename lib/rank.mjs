import { classify, normalize } from './classify.mjs';

// Offline concept expansion, deliberately small and editable. No embeddings or network.
const concepts = {
  brainstorming: ['ideation', 'brainstorm', 'generate ideas', 'explore ideas', 'think of ideas'],
  'multi agent': ['swarm', 'parallel agents', 'subagents', 'multiple agents', 'multiagent'],
  postgres: ['postgresql', 'psql'],
  javascript: ['js', 'nodejs', 'node.js'],
  typescript: ['ts'],
  python: ['py', 'pytest'],
  'machine learning': ['ml'],
  'artificial intelligence': ['ai'],
  kubernetes: ['k8s'],
  docker: ['containerize', 'dockerfile', 'containerise'],
  'ci cd': ['continuous integration', 'continuous delivery'],
  'code review': ['review code', 'review pull request', 'review pr', 'inspect code'],
  debugging: ['debug', 'troubleshoot', 'root cause', 'investigate bug'],
  optimize: ['optimization', 'optimise', 'speed up', 'improve performance'],
  testing: ['test', 'tests', 'unit tests', 'test suite'],
  accessibility: ['a11y', 'wcag', 'screen reader'],
  authentication: ['login', 'sign in', 'auth'],
  spreadsheet: ['xlsx', 'excel'],
  presentation: ['slide deck', 'powerpoint', 'pptx'],
  documentation: ['docs', 'readme'],
  'user interface': ['ui'],
  'user experience': ['ux'],
  'search engine optimization': ['seo'],
};
const stop = new Set(('a an the and or but to on off with without of for as is are can could would i you my me our we it this that these those please need want how what why where when which who do does should at in from into using use your now then more new by about help make give get write create build add find show tell run perform task request skill skills example simple best practices project work').split(' '));
function terms(value) {
  return normalize(value).split(' ').filter(w => w && !stop.has(w)).map(w => {
    if (w.length > 5 && w.endsWith('ies')) return w.slice(0, -3) + 'y';
    if (w.length > 4 && /[^sui]s$/.test(w)) return w.slice(0, -1);
    return w;
  });
}
function expansions(aliases) {
  return Object.entries({...concepts, ...aliases}).map(([term, synonyms]) => {
    if (!Array.isArray(synonyms) || synonyms.some(s => typeof s !== 'string'))
      throw new TypeError('Expected alias array for ' + term);
    const phrases = [term, ...synonyms].map(normalize).filter(Boolean);
    return {phrases, words: new Set(phrases.flatMap(terms))};
  });
}

// Confidence measures independent evidence, not a probability. A single
// matching alias family counts once no matter how many synonyms it produced.
function assess(hit, title, size, phraseMatch, groupCount) {
  const aliases = hit.concepts.size;
  const signals = hit.content + aliases;
  const coverage = Math.min(1, (hit.content + aliases * 0.8) / Math.max(1, size));
  const precision = hit.named / Math.max(1, title.size);
  const confidence = Math.min(1,
    0.36 * coverage + 0.11 * Math.min(3, signals)
    + (hit.named ? 0.13 : 0) + 0.15 * precision
    + (phraseMatch ? 0.18 : 0) + (groupCount ? 0.1 : 0));
  return Number(confidence.toFixed(3));
}

export function buildRouter(rows, config = {}) {
  const vocabulary = expansions(config.aliases);
  const postings = new Map();
  const names = new Map();
  let totalLength = 0;
  const docs = rows.map(row => {
    const name = normalize(row.name);
    if (!names.has(name)) names.set(name, []);
    names.get(name).push(row);
    const title = new Set(terms(name));
    const labels = new Set(terms((row.groups ?? []).join(' ')));
    const description = terms(row.description);
    totalLength += description.length;
    const freq = new Map();
    for (const word of description) freq.set(word, (freq.get(word) ?? 0) + 1);
    const doc = {row, name, title, length: description.length};
    for (const word of new Set([...title, ...freq.keys(), ...labels])) {
      if (!postings.has(word)) postings.set(word, []);
      postings.get(word).push({doc, count: freq.get(word) ?? 0, label: labels.has(word)});
    }
    return doc;
  });
  const avg = totalLength / docs.length || 1;
  return function route(query, {limit = 3, mode = 'hybrid', projectGroups = [], strict = config.strict === true,
    minConfidence = config.minConfidence ?? 0.55} = {}) {
    if (!['keyword', 'semantic', 'hybrid', 'adaptive'].includes(mode)) throw new RangeError('Unknown mode ' + mode);
    const adaptive = mode === 'adaptive';
    if (adaptive && (!Number.isFinite(minConfidence) || minConfidence < 0 || minConfidence > 1))
      throw new RangeError('Expected minConfidence between 0 and 1');
    if (!Number.isSafeInteger(limit) || limit < 0) throw new RangeError('Expected a nonnegative integer limit');
    const normalized = normalize(query);
    if (!normalized || !limit || !/\p{L}/u.test(normalized)) return [];
    if (names.has(normalized)) {
      return names.get(normalized).slice(0, limit).map(row => ({...row, score: 100,
        ...(adaptive ? {confidence: 1} : {}), reasons: ['exact name']}));
    }
    // Route first by taxonomy, then by term evidence. Intersecting at
    // postings time keeps unrelated skill files out of the candidate set.
    const groups = adaptive ? new Set(classify({name: normalized}, {categories: config.categories})) : null;
    groups?.delete('Uncategorized');
    const phrase = ' ' + normalized + ' ';
    const literal = new Set(terms(normalized));
    const weights = new Map([...literal].map(w => [w, 1]));
    const families = new Map();
    if (mode !== 'keyword') {
      for (const {phrases, words} of vocabulary) {
        if (phrases.some(p => phrase.includes(' ' + p + ' '))) {
          for (const w of words) if (!literal.has(w)) {
            weights.set(w, mode === 'semantic' ? 1 : 0.65);
            if (adaptive) families.set(w, phrases[0]);
          }
        }
      }
    }
    const hits = new Map();
    for (const [word, weight] of weights) {
      const matches = postings.get(word);
      if (!matches) continue;
      const idf = Math.log(1 + (docs.length - matches.length + 0.5) / (matches.length + 0.5));
      for (const {doc, count, label} of matches) {
        const inName = doc.title.has(word);
        if (!count && !inName && (mode === 'keyword' || word === 'uncategorized')) continue;
        // BM25 for description text plus boosts for short, high-signal fields.
        const bm25 = 2.2 * count / (count + 1.2 * (0.25 + 0.75 * doc.length / avg));
        const boost = (inName ? 2.6 : 0) + (label && mode !== 'keyword' ? 0.55 : 0);
        if (!hits.has(doc)) hits.set(doc, {raw: 0, direct: 0, named: 0, evidence: 0, reasons: [],
          ...(adaptive ? {content: 0, concepts: new Set(), groups: doc.row.groups?.filter(g => groups.has(g)) ?? []} : {})});
        const hit = hits.get(doc);
        if (adaptive && (inName || count)) {
          if (literal.has(word)) hit.content++;
          else hit.concepts.add(families.get(word));
        }
        hit.raw += weight * (idf + 0.25) * (boost + bm25);
        if (literal.has(word)) hit.direct++;
        if (inName) hit.named++;
        if (inName || count || (doc.row.groups ?? []).some(g => normalize(g) === word)) hit.evidence++;
        hit.reasons.push([literal.has(word) ? 'literal' : 'alias', inName ? 'name' : count ? 'description' : 'group', word].join(':'));
      }
    }
    const output = [];
    const fallback = [];
    for (const [doc, hit] of hits) {
      const {row, title, name} = doc;
      const namedPhrase = name.length >= 3 && phrase.includes(' ' + name + ' ');
      // One shared token in a longer task is often incidental. Still allow
      // short topic queries, explicit names and recognized alias phrases.
      if (!hit.evidence || (hit.evidence < 2 && literal.size > 1 && !namedPhrase
          && !hit.reasons.some(reason => reason.startsWith('alias:name:')))) continue;
      const precision = hit.named / (title.size || 1);
      const coverage = hit.direct / (literal.size || 1);
      // In conservative mode, require corroboration for short or sparse matches.
      // Only the exact-name shortcut above bypasses this check.
      if (strict && (!hit.named || (hit.direct < 3 && coverage < 0.5)
          || (literal.size > 1 && hit.direct < 2))) continue;
      let score = hit.raw * (1 + 0.45 * precision + 0.5 * coverage);
      let confidence;
      if (adaptive) {
        confidence = assess(hit, title, literal.size, namedPhrase, hit.groups.length);
        if (confidence < minConfidence) continue;
        score *= (0.5 + confidence) * (1 + 0.1 * Math.min(3, hit.groups.length));
        hit.reasons.push(hit.groups.length ? 'category:' + hit.groups.join(',') : 'fallback:global',
          'confidence:' + confidence);
      }
      if (namedPhrase) {
        score *= 1.3;
        hit.reasons.push('name in prompt');
      }
      if ((mode === 'hybrid' || adaptive) && projectGroups.length) {
        const group = row.groups?.find(g => projectGroups.includes(g));
        if (group) { score *= 1.2; hit.reasons.push('project:' + group); }
      }
      const pool = adaptive && groups.size && !hit.groups.length ? fallback : output;
      pool.push({...row, score: Number(score.toFixed(4)), ...(adaptive ? {confidence} : {}), reasons: hit.reasons});
    }
    const compare = (a,b) => b.score - a.score || a.name.localeCompare(b.name)
      || String(a.path).localeCompare(String(b.path));
    output.sort(compare);
    if (output.length < limit && fallback.length)
      output.push(...fallback.sort(compare).slice(0, limit - output.length));
    return output.slice(0, limit);
  };
}
