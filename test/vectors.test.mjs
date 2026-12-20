import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { buildVectorRouter } from '../lib/vectors.mjs';

const rows = [
  {name:'engine', description:'vehicle automobile'},
  {name:'automobile', description:'repair'},
  {name:'garden', description:'flowers soil'}
];

test('corpus vectors link a query to a neighbor through shared contexts', () => {
  const search = buildVectorRouter(rows, {vectorThreshold:0.15});
  const hits = search('vehicle');
  assert.deepEqual(hits.map(row => row.name), ['engine','automobile']);
  assert.ok(hits[0].score > hits[1].score);
  assert.match(hits[1].reasons[0], /random-index cosine/);
  assert.deepEqual(hits, buildVectorRouter([...rows].reverse(), {vectorThreshold:0.15})('vehicle'));
  assert.deepEqual(search('vehicle',{limit:1}), hits.slice(0,1));
  assert.deepEqual(search('nonexistent'), []);
  assert.deepEqual(buildVectorRouter([])('nonexistent'), []);
});

test('exact name, threshold and limit checks', () => {
  const search = buildVectorRouter(rows, {vectorThreshold:1});
  assert.equal(search('$Engine')[0].name,'engine');
  assert.deepEqual(search('$Engine',{limit:0}),[]);
  assert.deepEqual(search('vehicle'),[]);
  assert.throws(()=>search('engine',{limit:-1}), RangeError);
  assert.throws(()=>buildVectorRouter(rows,{vectorThreshold:NaN}), RangeError);
});

test('local text vectors bridge unseen terms while retaining corpus-only matches', t => {
  const root = mkdtempSync(join(tmpdir(),'skilltree-vectors-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const vectorFile = join(root,'sample.vec');
  writeFileSync(vectorFile,'3 2\ngarden 1 0\nbotany 1 0\nengine 0 1\n');
  const search = buildVectorRouter(rows,{vectorFile});
  assert.equal(search('botany')[0].name,'garden');
  assert.match(search('botany')[0].reasons[0], /pretrained cosine/);
  assert.equal(search('vehicle')[0].name,'engine');
  assert.throws(()=>buildVectorRouter(rows,{vectorFile:root}), /regular vector file/);
  assert.throws(()=>buildVectorRouter(rows,{vectorFile:'relative.vec'}), /absolute path/);
  for (const bad of ['a NaN 3','a 0 0','a 1 2\nb 1 2 3','2 50\n']) {
    writeFileSync(vectorFile,bad);
    assert.throws(()=>buildVectorRouter(rows,{vectorFile}), /vector/);
  }
});
