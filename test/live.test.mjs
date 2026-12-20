import test from 'node:test';
import assert from 'node:assert/strict';
import {runLive,parseTrial} from '../bench/live.mjs';
const log=(...items)=>items.map(i=>JSON.stringify(i)).join('\n');

test('pilot dry run pairs each task with all four arms without needing host credentials',async()=>{
  const a=await runLive([],{host:'codex',seed:1,repeats:2});
  assert.equal(a.calls,80);
  assert.equal(a.live,false);
  assert.deepEqual(a.trials,[]);
  assert.deepEqual(a.plan,(await runLive([],{host:'claude',seed:1,repeats:2})).plan);
  assert.notDeepEqual(a.plan,(await runLive([],{host:'codex',seed:2,repeats:2})).plan);
  const pairs=Object.groupBy(a.plan,t=>t.task+t.repeat);
  assert.equal(Object.keys(pairs).length,20);
  for(const p of Object.values(pairs)) assert.deepEqual(p.map(t=>t.condition).sort(),['baseline','both','native','routed']);
});

test('pilot rejects invalid consent, unsafe skill names and invalid configuration before spawning',async()=>{
  assert.equal((await runLive([],{host:'codex',live:'true'})).live,false);
  await assert.rejects(runLive([{name:'../bad',description:'invalid'}],{host:'claude'}),/Invalid/);
  await assert.rejects(runLive([],{host:'codex',live:true,bin:'relative'}),/absolute/);
  await assert.rejects(runLive([],{host:'codex',repeats:0}),/Invalid/);
  await assert.rejects(runLive([],{host:'claude',bin:process.execPath,model:'m',live:true,work:process.cwd()}),/empty/);
});

test('Codex parser counts commands once and does not add cached tokens twice',()=>{
  const text=log({type:'item.started',item:{type:'command_execution'}},
    {type:'item.completed',item:{type:'command_execution',command:'node skilltree.mjs search --json -- example'}},
    {type:'item.completed',item:{type:'agent_message',text:' 114\n'}},
    {type:'turn.completed',usage:{input_tokens:150,cached_input_tokens:100,output_tokens:42,reasoning_output_tokens:12}});
  assert.deepEqual(parseTrial('codex',text,'114'),{input:150,output:42,cached:100,reasoning:12,tools:1,invoked:true,success:true});
});

test('Claude parser accounts for cache creation and rejects extra answer text',()=>{
  const text=log({type:'assistant',message:{content:[{type:'tool_use',name:'Skill',input:{skill:'skilltree-router'}}]}},
    {type:'result',result:'Answer: 114',usage:{input_tokens:6,cache_creation_input_tokens:20,cache_read_input_tokens:82,output_tokens:5}});
  assert.deepEqual(parseTrial('claude',text,'114'),{input:108,output:5,cached:82,reasoning:null,tools:1,invoked:true,success:false});
});

test('failed or unmetered calls abort rather than silently scoring zero',()=>{
  assert.throws(()=>parseTrial('claude',log({type:'result',is_error:true}),'a'),/failed/);
  assert.throws(()=>parseTrial('codex',log({type:'turn.completed'}),'a'),/usage/);
});

test('offline Claude fixture verifies all profiles, adapter visibility and trial logs',async t=>{
  const {default:child}=await import('node:child_process');
  const {syncBuiltinESMExports}=await import('node:module');
  const {mkdtempSync,readdirSync,readFileSync,realpathSync,rmSync}=await import('node:fs');
  const {tmpdir}=await import('node:os');
  const {join,basename,dirname}=await import('node:path');
  const work=realpathSync(mkdtempSync(join(tmpdir(),'skilltree-offline-')));
  const saved=process.env.ANTHROPIC_API_KEY;
  process.env.ANTHROPIC_API_KEY='fake-key';
  const stub=t.mock.method(child,'spawnSync',(bin,args,{env,cwd})=>{
    assert.ok(cwd.startsWith(work));
    assert.ok(env.CLAUDE_CONFIG_DIR.startsWith(work));
    if(args[0]==='--version') return {status:0,stdout:'Claude Code offline fixture'};
    assert.equal(env.ANTHROPIC_API_KEY,'fake-key');
    assert.ok(args.includes('--bare'));
    const names=readdirSync(join(args[args.indexOf('--add-dir')+1],'.claude','skills'));
    const arm=basename(dirname(cwd));
    assert.equal(names.includes('skilltree-router'),['both','routed'].includes(arm));
    assert.equal(names.includes('pilot-avatar'),['native','both'].includes(arm));
    assert.equal(names.includes('sample'),['native','both'].includes(arm));
    return {status:0,stdout:log({type:'result',result:'114',usage:{input_tokens:12,output_tokens:4}})};
  });
  syncBuiltinESMExports();
  try {
    const result=await runLive([{name:'sample',description:'Example only'}],
      {work,model:'fixture',host:'claude',bin:process.execPath,live:true});
    assert.equal(result.trials.length,40);
    assert.equal(result.trials.filter(row=>row.success).length,4);
    assert.equal(readFileSync(join(work,'trials.jsonl'),'utf8').trim().split('\n').length,40);
  } finally {
    stub.mock.restore();
    syncBuiltinESMExports();
    if(saved===undefined) delete process.env.ANTHROPIC_API_KEY;
    else process.env.ANTHROPIC_API_KEY=saved;
    if(dirname(work)===realpathSync(tmpdir())&&basename(work).startsWith('skilltree-offline-')) rmSync(work,{recursive:true,force:true});
  }
});
