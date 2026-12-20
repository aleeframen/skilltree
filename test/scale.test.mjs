import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeScale,measureSection,selection} from '../bench/scale.mjs';
import {graph,html} from '../bench/report.mjs';
import {summarize} from '../bench/stats.mjs';
import {trials} from '../bench/cases.mjs';

const rows=trials.slice(0,16).map(([description,g,name])=>({name,description,path:'/tmp/'+name+'/SKILL.md',groups:[g]}));
const raw={seed:117,client:'codex test',count:rows.length,results:[
 {condition:'native',size:16,entries:13,bytes:12300},
 {condition:'native',size:10,entries:11,bytes:5000},
 {condition:'baseline',entries:1,bytes:700},
 {condition:'both',entries:13,bytes:12500,router:true},
 {condition:'routed',entries:2,bytes:980,router:true}
]};
test('nested samples keep target skills and do not mutate the catalog',()=>{
  const before=JSON.stringify(rows);
  const a=selection(rows,12);
  assert.deepEqual(a,selection(rows,12));
  assert.deepEqual(a.slice(0,8),rows.slice(0,8));
  assert.notDeepEqual(a,selection(rows,99));
  assert.equal(before,JSON.stringify(rows));
});
test('offline measurements include adapter and lookup, never full user paths',()=>{
  const r=analyzeScale(rows,raw);
  assert.equal(r.positives,8);
  assert.equal(r.points[0].visibleNative,10);
  assert.ok(r.points[0].lookupBytes>r.adapterBytes);
  assert.equal(r.points[0].routedBytes,r.routerSectionBytes+r.points[0].lookupBytes);
  assert.equal(r.points[1].nativeTokenEstimate,3075);
  assert.ok(r.coexistReductionPct<0);
  const hidden=structuredClone(raw);
  hidden.results.find(x=>x.condition==='both').router=false;
  assert.equal(analyzeScale(rows,hidden).coexistBytes,null);
  assert.doesNotMatch(graph(r),/NaN|Infinity|\/tmp\//);
  assert.match(html(r),/Show measured bytes<\/button>/);
  assert.match(graph(r),/Estimated tokens used/);
  assert.match(graph(r),/Number of skills/);
  assert.match(graph(r),/Native Codex/);
  assert.match(graph(r),/With SkillTree/);
  assert.match(graph(r),/3,075 tokens/);
  assert.equal(graph(r).match(/<polyline/g).length,2);
  assert.match(graph(r,false),/Text size \(kB\)/);
  assert.throws(()=>analyzeScale(rows,{...raw,results:raw.results.slice(1)}));
});
test('renderer measures UTF8 and rejects unrelated messages',()=>{
  const text='<skills_instructions>é (file: path)</skills_instructions>';
  assert.deepEqual(measureSection([{content:[{text},{text:'private'}]}]),{bytes:Buffer.byteLength(text),entries:1,router:false});
  assert.throws(()=>measureSection([]));
});
test('live reports distinguish raw client data and escape text',()=>{
  const items=['native','routed'].map(condition=>({condition,repeat:1,task:'one',success:true,input:12,output:3,ms:10}));
  const page=html({kind:'live',host:'<test>',model:'m',trials:items,stats:summarize(items)});
  assert.match(page,/&lt;test&gt;/);
  assert.doesNotMatch(page,/<button/);
});
