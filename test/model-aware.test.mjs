import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,writeFileSync,readFileSync,existsSync,realpathSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {configuration,schedule,benchmark,prepareTrial} from '../bench/model-aware.mjs';
import {grade,tasks,corpus,corpusHash,taskById} from '../bench/model-cases.mjs';
import {normalizeUsage,parseProvider,priceEstimate,runProcess} from '../bench/model-providers.mjs';
import {summarize} from '../bench/model-report.mjs';

const cli=fileURLToPath(new URL('../bench/model-aware.mjs',import.meta.url));
const fixtureProfile={id:'fixture',host:'jsonl',model:'fixture-model',version:'fixture-v1',bin:process.execPath,synthetic:true};
function privateDir(t){
  const root=realpathSync(mkdtempSync(join(tmpdir(),'model-eval-test-')));
  t.after(()=>rmSync(root,{recursive:true,force:true}));return root;
}
const jsonl=(...items)=>items.map(x=>JSON.stringify(x)).join('\n');
test('model-aware plans are deterministic, interleave profiles, balance paired order and never run a provider',async()=>{
  const raw={profiles:[fixtureProfile,{id:'another',host:'codex',model:'requested-only',effort:'high'}],seed:12,repeats:4,distractors:3};
  const cfg=configuration(raw),plan=schedule(cfg);
  assert.deepEqual(plan,schedule(configuration(raw)));
  assert.equal(plan.length,2*2*8*4);
  for(let i=0;i<plan.length;i+=2){
    const [a,b]=plan.slice(i,i+2);assert.equal(a.profile,b.profile);assert.equal(a.task,b.task);
    assert.equal(a.repeat,b.repeat);assert.notEqual(a.condition,b.condition);
  }
  for(const p of cfg.profiles)for(const t of tasks){
    const rows=plan.filter(x=>x.profile===p.id&&x.task===t.id);
    assert.equal(rows.filter((x,i)=>i%2===0&&x.condition==='native').length,2);
  }
  const result=await benchmark(raw);
  assert.equal(result.executedCalls,0);
  assert.equal(result.provenance.evidence,'plan-only');
  assert.equal(result.provenance.profiles[1].modelRequested,'requested-only');
  assert.deepEqual(result.trials,[]);
  assert.ok(!JSON.stringify(result).includes(process.execPath));
});
test('fixtures assess operational outcomes, accept key reorder, and reject wrong values or schema',()=>{
  const target=taskById('retry-schedule');
  assert.equal(grade(target,{permanentRetries:0,delaysMs:[137,274,548,900,900]}).success,true);
  const wrong=grade(target,{permanentRetries:1,delaysMs:[137,274,548,900,900]});
  assert.equal(wrong.success,false);assert.equal(wrong.checks.delaysMs,true);
  assert.equal(grade(target,{...target.expected,unexpected:'must not pass'}).schema,false);
  assert.equal(grade(target,'not JSON').success,false);
  assert.equal(corpus(10).length,16);
  assert.equal(corpusHash(corpus(10)),corpusHash(corpus(10)));
  assert.notEqual(corpusHash(corpus(10)),corpusHash(corpus(11)));
});
test('provider usage totals respect Codex nested cached/reasoning and Claude separate cache buckets',()=>{
  const c=normalizeUsage('codex',{input_tokens:100,cached_input_tokens:35,output_tokens:20,reasoning_output_tokens:12});
  assert.deepEqual(c,{input:100,output:20,cached:35,cacheWrite:0,reasoning:12});
  const a=normalizeUsage('claude',{input_tokens:30,cache_read_input_tokens:50,cache_creation_input_tokens:20,output_tokens:20,output_tokens_details:{thinking_tokens:7}});
  assert.deepEqual(a,{input:100,output:20,cached:50,cacheWrite:20,reasoning:7});
  assert.equal(normalizeUsage('claude',{input_tokens:20,output_tokens:8}).input,null);
  assert.throws(()=>normalizeUsage('codex',{input_tokens:10,cached_input_tokens:11,output_tokens:2}),/Inconsistent/);
  assert.throws(()=>normalizeUsage('jsonl',{input:10,output:1,reasoning:4}),/Inconsistent/);
  const rates={input:2,output:4,cacheRead:1,cacheWrite:3};
  assert.equal(priceEstimate(a,rates,true),(30*2+50+20*3+20*4)/1e6);
  assert.equal(priceEstimate(c,rates,false),null);
  assert.equal(priceEstimate({...c,cached:null},rates,true),null);
  assert.equal(priceEstimate(c,null,true),null);
});
test('provider parsers require terminal event, never double count assistant usage, and record observed selection only',()=>{
  const expected='marigold-retry-policy',known=[expected];
  const codex=parseProvider('codex',jsonl({type:'item.completed',item:{type:'command_execution',command:'node "/tmp/skilltree.mjs" search --cached -- review policy'}},
    {type:'item.completed',item:{type:'command_execution',command:'cat /tmp/'+expected+'/SKILL.md'}},
    {type:'item.completed',item:{type:'agent_message',text:'{}'}},{type:'turn.completed',usage:{input_tokens:100,output_tokens:20}}),'model-id',known);
  assert.equal(codex.routerObserved,true);assert.deepEqual(codex.skills,known);
  assert.equal(codex.modelMatch,null);assert.equal(codex.usage.input,100);
  const a=parseProvider('claude',jsonl({type:'system',subtype:'init',model:'model-id'},
    {type:'assistant',message:{model:'model-id',content:[{type:'tool_use',name:'Skill',input:{skill:expected}}],usage:{input_tokens:500}}},
    {type:'assistant',message:{model:'model-id',content:[],usage:{input_tokens:500}}},
    {type:'result',subtype:'success',result:'{}',usage:{input_tokens:30,cache_read_input_tokens:40,cache_creation_input_tokens:10,output_tokens:5}}),'model-id',known);
  assert.equal(a.usage.input,80);assert.deepEqual(a.skills,known);assert.equal(a.modelMatch,true);
  assert.throws(()=>parseProvider('codex',jsonl({type:'turn.completed'},{type:'turn.completed'}),'id'),/duplicate/);
  const bad=parseProvider('jsonl',jsonl({type:'result',schema:1,ok:true,model:'other-model',result:{},usage:{input:3,output:2,cached:8}}),'model-id');
  assert.equal(bad.modelMatch,false);assert.equal(bad.usageIssue,'invalid');assert.equal(bad.usage.input,null);
  assert.equal(bad.observationAvailable,false);
});
test('paired reports count failed attempts, leave incomplete usage null, and reject unmatched arms',()=>{
  const row=(task,condition,{success=true,kind='target',input=10,output=5,wallMs=100,status=success?'ok':'wrong'}={})=>({
    profile:'a',task,repeat:1,condition,kind,success,status,input,output,cached:input==null?null:0,cacheWrite:input==null?null:0,
    reasoning:null,tokens:input==null||output==null?null:input+output,wallMs,estimatedUsd:null,
    specialistObserved:kind==='target',expectedSkillObserved:kind==='target'?true:null,routerObserved:condition==='routed'
  });
  const rows=[row('one','native',{success:false}),row('one','routed'),row('two','native',{kind:'control'}),
    row('two','routed',{kind:'control',success:false,status:'timeout',input:null,output:null,wallMs:300})];
  const s=summarize(rows).a;
  assert.equal(s.native.successRate,.5);assert.equal(s.routed.successRate,.5);
  assert.equal(s.routed.failures.timeout,1);assert.equal(s.routed.totalTokens,null);
  assert.equal(s.routed.usageCompleteTrials,1);assert.equal(s.routed.usageKnownSubtotal,15);
  assert.equal(s.paired.routedWins,1);assert.equal(s.paired.nativeWins,1);
  assert.equal(s.paired.totalTokens.pairs,1);assert.equal(s.paired.totalTokens.coverage,.5);
  assert.equal(s.routed.controlAbstentionEvidenceRate,1);
  assert.throws(()=>summarize(rows.slice(1)),/Incomplete/);
  assert.throws(()=>summarize([...rows,rows[0]]),/Duplicate/);
});
test('isolated native vs routed corpus and actual local SkillTree search in a synthetic generic runner',async t=>{
  const root=privateDir(t),runner=join(root,'fixture.mjs');
  writeFileSync(runner,`
    import {readFileSync,readdirSync,existsSync} from 'node:fs';
    import {join} from 'node:path';
    import {execFileSync} from 'node:child_process';
    let data='';for await(const chunk of process.stdin)data+=chunk;
    const request=JSON.parse(data);
    if(process.env.CODEX_API_KEY||process.env.ANTHROPIC_API_KEY||process.env.SKILLTREE_BENCH_API_KEY)throw Error('unexpected credential');
    const native=join(request.cwd,'.agents','skills');
    const folders=readdirSync(native);
    let selected=[],used=false;
    if(request.condition==='routed'){
      if(folders.join(',')!=='skilltree-router'||!existsSync(join(request.cwd,'.skilltree','index.sqlite')))throw Error('routing not isolated');
      if(request.task==='retry-schedule'){
        const matches=JSON.parse(execFileSync(process.execPath,[request.router,'search','--cached','--compact','--','Marigold retry policy'],{cwd:request.cwd,encoding:'utf8'}));
        if(matches[0]?.name!=='marigold-retry-policy')throw Error('actual SkillTree failed');
        if(!readFileSync(matches[0].path,'utf8').includes('137 ms'))throw Error('unequal knowledge');
        selected=[matches[0].name];used=true;
      }
    }else{
      if(folders.includes('skilltree-router')||folders.length!==9||existsSync(join(request.cwd,'.skilltree')))throw Error('native not isolated');
      if(request.task==='retry-schedule'){
        if(!readFileSync(join(native,'marigold-retry-policy','SKILL.md'),'utf8').includes('137 ms'))throw Error('unequal knowledge');
        selected=['marigold-retry-policy'];
      }
    }
    console.log(JSON.stringify({type:'progress',message:'RAW_CANARY_NEVER_SAVED'}));
    const result=request.task==='retry-schedule'?{delaysMs:[137,274,548,900,900],permanentRetries:0}:{total:13,even:false};
    console.log(JSON.stringify({schema:1,type:'result',ok:true,model:request.model,result,
      usage:{input:request.condition==='routed'?80:120,output:20,cached:10,cacheWrite:0,reasoning:5},
      observations:{routerInvoked:used,selectedSkills:selected}}));
  `);
  const cfg={profiles:[{...fixtureProfile,args:[runner]}],repeats:1,distractors:3,tasks:['retry-schedule','control-logic']};
  const r=await benchmark(cfg,{mode:'simulate',maxCalls:4});
  assert.equal(r.provenance.evidence,'synthetic-runner-not-model-evidence');
  assert.equal(r.executedCalls,4);
  assert.equal(r.summary.fixture.native.successRate,1);
  assert.equal(r.summary.fixture.routed.successRate,1);
  assert.equal(r.summary.fixture.paired.totalTokens.meanDelta,-40);
  assert.equal(r.summary.fixture.routed.controlAbstentionEvidenceRate,1);
  assert.ok(!JSON.stringify(r).includes('RAW_CANARY_NEVER_SAVED'));
  assert.ok(!JSON.stringify(r).includes('Calculate delays'));
  assert.ok(!JSON.stringify(r).includes('delaysMs":['));
  await assert.rejects(()=>benchmark(cfg,{mode:'simulate',maxCalls:3}),/max-calls/);
  await assert.rejects(()=>benchmark(cfg,{mode:'live',maxCalls:4}),/Synthetic/);
});
test('generic timeout and malformed event failures are bounded and plan CLI refuses existing output',async t=>{
  const r=await runProcess(process.execPath,['-e','setInterval(()=>{},1000)'],{timeoutMs:100});
  assert.equal(r.status,'timeout');assert.ok(r.wallMs<3000);
  const big=await runProcess(process.execPath,['-e','console.log("x".repeat(10000))'],{maxBytes:100,timeoutMs:1000});
  assert.equal(big.status,'output-limit');
  const root=privateDir(t),config=join(root,'config.json'),out=join(root,'summary.json');
  writeFileSync(config,JSON.stringify({profiles:[fixtureProfile],tasks:['control-logic'],repeats:1,distractors:0}));
  const call=(...args)=>spawnSync(process.execPath,[cli,'--config',config,...args],{cwd:root,encoding:'utf8'});
  assert.equal(call('--out',out).status,0);
  assert.equal(JSON.parse(readFileSync(out,'utf8')).plannedCalls,2);
  assert.notEqual(call('--out',out).status,0);
  assert.notEqual(call('--simulate','--max-calls','1').status,0);
});
