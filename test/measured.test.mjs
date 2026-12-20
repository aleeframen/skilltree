import {test} from 'node:test';
import assert from 'node:assert/strict';
import {tokenizer,sha256} from '../bench/o200k.mjs';
import {measureSection} from '../bench/scale.mjs';
import {measuredReport} from '../bench/measured.mjs';
import {graph,html} from '../bench/report.mjs';

const raw={encoding:'o200k_base',seed:117,count:10,results:[
  {condition:'native',size:10,entries:15,tokens:1000,router:false},
  {condition:'routed',size:0,entries:6,tokens:120,router:true},
  {condition:'baseline',size:0,entries:5,tokens:100,router:false},
  {condition:'both',size:10,entries:16,tokens:1020,router:true}
]};
const calls={encoding:'o200k_base',seed:117,sha256,adapterTokens:30,sizes:[
  {size:10,scaleCount:2,records:[
    {id:0,commandTokens:10,outputTokens:60,positive:true,hit:true},
    {id:1,commandTokens:20,outputTokens:10,positive:false,hit:true},
    {id:2,commandTokens:20,outputTokens:50,positive:false,hit:false}
  ]}
]};
test('component accounting includes both static inputs, command and stdout once',()=>{
  const r=measuredReport(raw,calls);
  assert.equal(r.points[0].routedTokens,200);
  assert.equal(r.points[0].reductionPct,80);
  assert.equal(r.expanded.routedTokens,220);
  assert.equal(r.expanded.falsePositives,1);
  assert.match(html(r),/o200k_base/);
  assert.doesNotMatch(graph(r),/Estimated|NaN|Infinity/);
});
test('incomplete and inconsistent inputs are rejected',()=>{
  assert.throws(()=>measuredReport(raw,{...calls,sha256:'invalid'}));
  assert.throws(()=>measuredReport(raw,{...calls,encoding:null}));
  assert.throws(()=>measuredReport(raw,{...calls,seed:1}));
  assert.throws(()=>measuredReport({...raw,results:raw.results.slice(1)},calls));
  assert.throws(()=>measuredReport(raw,{...calls,sizes:[]}));
});
test('only the Codex skills section is tokenized',()=>{
  const text='<skills_instructions>demo (file: example)</skills_instructions>';
  const r=measureSection([{content:[{text:'not a skill'},{text}]}],s=>{assert.equal(s,text);return 12});
  assert.equal(r.tokens,12);
});
test('invalid vocabulary never silently falls back to estimates',()=>{
  assert.throws(()=>tokenizer(new URL('../package.json',import.meta.url)),/Wrong vocabulary/);
});
if(process.env.SKILLTREE_TEST_VOCAB) test('pinned o200k_base passes the three reference sequences and simple text',()=>{
  const {encode,count}=tokenizer(process.env.SKILLTREE_TEST_VOCAB);
  assert.deepEqual(encode('hello world'),[24912,2375]);
  assert.equal(count(''),0);
});
