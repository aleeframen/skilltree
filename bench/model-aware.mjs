#!/usr/bin/env node
// Synthetic, opt-in model comparison. No network or provider call by default.
import {parseArgs} from 'node:util';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {dirname,isAbsolute,join,resolve} from 'node:path';
import {tmpdir,platform,arch} from 'node:os';
import {existsSync,lstatSync,mkdtempSync,mkdirSync,readdirSync,readFileSync,realpathSync,rmSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {scan,list} from '../lib/catalog.mjs';
import {tasks,taskById,taskPrompt,corpus,corpusHash,suiteHash,SUITE,grade} from './model-cases.mjs';
import {summarize} from './model-report.mjs';
import {parseProvider,priceEstimate,runProcess,emptyUsage} from './model-providers.mjs';

const entry=fileURLToPath(new URL('../skilltree.mjs',import.meta.url));
const base=dirname(entry);
const profilesLimit=12,trialLimit=800;
const modes=['codex','claude','jsonl'];
const idPattern=/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,119}$/;
const id=s=>typeof s==='string'&&idPattern.test(s);
const int=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
const secretName={codex:'CODEX_API_KEY',claude:'ANTHROPIC_API_KEY',jsonl:'SKILLTREE_BENCH_API_KEY'};
const help=`Model-aware paired benchmark (Node 24+)
  node bench/model-aware.mjs --config FILE [--out FILE]
  node bench/model-aware.mjs --config FILE --preflight [--out FILE]
  node bench/model-aware.mjs --config FILE --live --max-calls N [--out FILE]
  node bench/model-aware.mjs --config FILE --simulate --max-calls N [--out FILE]
Default: plan only, no provider invocation. Preflight: Codex local debug prompt
discovery only; no model session. Live: explicitly authorized API usage.
--simulate is for a declared synthetic JSONL test runner, not model evidence.
Read docs/model-aware.md for config, isolated runtime and cost limitations.`;

export function configuration(raw){
  if(!raw||typeof raw!=='object'||Array.isArray(raw)||!Array.isArray(raw.profiles)||
    raw.profiles.length<1||raw.profiles.length>profilesLimit)throw Error('Supply 1..12 benchmark profiles');
  const defaults={seed:42,repeats:2,distractors:64,timeoutMs:90000};
  const cfg=Object.fromEntries(Object.entries(defaults).map(([k,v])=>[k,raw[k]??v]));
  if(!int(cfg.seed,0,2**32-1)||!int(cfg.repeats,1,12)||!int(cfg.distractors,0,5000)||!int(cfg.timeoutMs,100,300000))
    throw Error('Invalid seed, repeats, distractors or timeoutMs');
  const ids=raw.tasks??tasks.map(t=>t.id);
  if(!Array.isArray(ids)||!ids.length||ids.length>tasks.length||new Set(ids).size!==ids.length||ids.some(x=>!taskById(x)))
    throw Error('Unknown or duplicate requested task');
  cfg.tasks=[...ids];cfg.profiles=raw.profiles.map(p=>{
    if(!p||!id(p.id)||!modes.includes(p.host)||!id(p.model)||p.effort!=null&&!id(p.effort))
      throw Error('Each profile needs a safe id, host, exact model and optional effort');
    if(p.bin!=null&&(typeof p.bin!=='string'||!isAbsolute(p.bin)))throw Error('Provider bin must be an absolute executable path');
    if(p.host==='jsonl'&&(!id(p.version)||!Array.isArray(p.args??[])||!(p.args??[]).every(x=>typeof x==='string'&&!x.includes('\0'))))
      throw Error('JSONL provider needs a version and optional string args');
    if(p.host!=='jsonl'&&(p.args!=null||p.synthetic!=null))throw Error('Only JSONL profiles accept args/synthetic');
    if(p.synthetic!=null&&typeof p.synthetic!=='boolean')throw Error('Invalid synthetic flag');
    if(p.tier!=null&&(!id(p.tier)||p.host!=='codex'))throw Error('Optional tier is supported only by Codex');
    if(p.maxBudgetUsd!=null&&(p.host!=='claude'||!Number.isFinite(p.maxBudgetUsd)||p.maxBudgetUsd<=0||p.maxBudgetUsd>100))
      throw Error('Optional per-trial maxBudgetUsd must be positive (Claude only)');
    let rates=null;
    if(p.rates!=null){
      const r=p.rates;
      if(!r||r.model!==p.model||typeof r.source!=='string'||!r.source.startsWith('https://')||r.source.length>300||
           typeof r.asOf!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(r.asOf)||
           !['input','output','cacheRead','cacheWrite'].every(k=>Number.isFinite(r[k])&&r[k]>=0&&r[k]<10000))
        throw Error('Rates require exact model, HTTPS source, asOf date and explicit four USD per-million rates');
      const source=new URL(r.source);
      if(source.username||source.password||source.search||source.hash)throw Error('Rate source must be a public clean URL');
      rates={model:r.model,source:source.toString(),asOf:r.asOf,input:r.input,output:r.output,cacheRead:r.cacheRead,cacheWrite:r.cacheWrite};
    }
    return {id:p.id,host:p.host,model:p.model,effort:p.effort??null,tier:p.tier??null,
      bin:p.bin??null,args:p.args??[],version:p.version??null,synthetic:p.synthetic===true,rates,
      maxBudgetUsd:p.maxBudgetUsd??null};
  });
  if(new Set(cfg.profiles.map(p=>p.id)).size!==cfg.profiles.length)throw Error('Profile IDs must be unique');
  const n=cfg.tasks.length*cfg.profiles.length*cfg.repeats*2;
  if(n>trialLimit||n*(cfg.distractors+6)>1000000)throw Error('Benchmark exceeds bounded size; choose fewer profiles, tasks, repeats or distractors');
  return cfg;
}
function rng(seed){
  let state=seed>>>0;
  return ()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/2**32;};
}
function shuffle(xs,random){
  const a=[...xs];for(let i=a.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;
}
export function schedule(cfg){
  const random=rng(cfg.seed),first=new Map();
  for(const p of cfg.profiles){
    const initial=random()<.5?0:1;
    shuffle(cfg.tasks,random).forEach((task,i)=>first.set(JSON.stringify([p.id,task]),(i+initial)%2));
  }
  const plan=[];
  for(let repeat=1;repeat<=cfg.repeats;repeat++)for(const task of shuffle(cfg.tasks,random))
    for(const p of shuffle(cfg.profiles,random)){
      const nativeFirst=(first.get(JSON.stringify([p.id,task]))+repeat-1)%2===0;
      for(const condition of nativeFirst?['native','routed']:['routed','native'])
        plan.push({profile:p.id,task,repeat,condition,kind:taskById(task).skill?'target':'control'});
    }
  return plan;
}
function folder(path){mkdirSync(path,{recursive:true,mode:0o700});return path;}
function makeScratch(){
  const root=realpathSync(mkdtempSync(join(tmpdir(),'skilltree-model-eval-')));
  // Prevent inherited project config / skills and managed hooks in this benchmark.
  try{
    for(let path=root;;path=dirname(path)){
      if(['.git','.agents','.claude','.codex','AGENTS.md','AGENTS.override.md','CLAUDE.md','.mcp.json'].some(n=>existsSync(join(path,n))))
        throw Error('Inherited project instructions or configuration; use a clean isolated machine');
      if(dirname(path)===path)break;
    }
    if(['/etc/codex','/etc/claude-code','/Library/Application Support/ClaudeCode'].some(existsSync))
      throw Error('Managed provider configuration detected; use an isolated evaluation machine');
    return root;
  }catch(err){rmSync(root,{recursive:true,force:true});throw err;}
}
function skillsAt(root,files){
  for(const s of files)writeFileSync(join(folder(join(root,s.name)),'SKILL.md'),s.body,{flag:'wx',mode:0o600});
}
function environment(root){
  const home=folder(join(root,'home')),profile=folder(join(home,'provider')),tmp=folder(join(root,'tmp'));
  const env={HOME:home,USERPROFILE:home,CODEX_HOME:profile,CLAUDE_CONFIG_DIR:profile,
    APPDATA:profile,LOCALAPPDATA:profile,XDG_CONFIG_HOME:profile,XDG_CACHE_HOME:folder(join(home,'cache')),
    TMPDIR:tmp,TEMP:tmp,TMP:tmp,PATH:process.env.PATH??'',DISABLE_AUTOUPDATER:'1',
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC:'1',CLAUDE_CODE_DISABLE_AUTO_MEMORY:'1',CI:'1'};
  for(const key of ['SystemRoot','ComSpec','PATHEXT','WINDIR','LANG','LC_ALL'])if(process.env[key])env[key]=process.env[key];
  return env;
}
const nativeGuidance='Use a relevant local specialist skill only when the substantive task benefits from it; skip unrelated tasks. No network or edits.';
const routedGuidance='Consult SkillTree once for a substantive task if specialist knowledge may help; skip unrelated tasks. Read only a relevant original skill. No network or edits.';
function routerSkill(){
  const safe=entry.replaceAll('\\','/');
  if(/["\x00-\x1f$\x60%!]/.test(safe))throw Error('SkillTree checkout path cannot be embedded safely in a shell command');
  return {name:'skilltree-router',body:`---
name: skilltree-router
description: Select relevant trusted local specialist skills for technical tasks. Skip unrelated requests.
---
Summarize the current task in plain non-sensitive words. From the project directory run:

    node "${safe}" search --cached --json --compact -- QUERY

Replace QUERY with plain words only. Use only the most relevant original SKILL.md; if no match, continue without a skill. No file edits or network.
`};
}
export function prepareTrial(root,condition,host,files){
  const cwd=folder(join(root,'project')),extra=folder(join(root,'provider-skills'));
  const native=host==='claude'?join(extra,'.claude','skills'):join(cwd,'.agents','skills');
  const library=join(root,'library');
  if(condition==='native')skillsAt(native,files);
  else{
    folder(library);skillsAt(library,files);skillsAt(native,[routerSkill()]);
    const state=folder(join(cwd,'.skilltree')),config={roots:[library],mode:'adaptive'};
    writeFileSync(join(state,'config.json'),JSON.stringify(config),{flag:'wx',mode:0o600});
    const db=new DatabaseSync(join(state,'index.sqlite'));
    try{
      scan(db,[library],config);
      const actual=new Set(list(db).map(x=>x.name));
      if(actual.size!==files.length||files.some(f=>!actual.has(f.name)))throw Error('Synthetic corpus index mismatch');
    }finally{db.close();}
  }
  const guidance=condition==='native'?nativeGuidance:routedGuidance+' Use the installed skilltree-router skill.';
  // Claude bare mode skips CLAUDE.md; its invocation supplies the same guidance.
  // Codex and generic Agent Skills hosts load the disposable AGENTS.md.
  if(host!=='claude')writeFileSync(join(cwd,'AGENTS.md'),guidance+'\n',{flag:'wx',mode:0o600});
  return {cwd,extra,library:condition==='routed'?library:null,guidance,env:environment(root)};
}
function portableProfile(p,version=null){
  return {id:p.id,host:p.host,modelRequested:p.model,effortRequested:p.effort,tierRequested:p.tier,
    version:version??p.version,synthetic:p.synthetic,rates:p.rates,maxBudgetUsd:p.maxBudgetUsd};
}
function sourceHash(){
  const hash=createHash('sha256'),files=['skilltree.mjs','package.json',
    ...readdirSync(join(base,'lib')).filter(f=>f.endsWith('.mjs')).map(f=>'lib/'+f),
    ...['model-aware.mjs','model-providers.mjs','model-report.mjs','model-cases.mjs'].map(f=>'bench/'+f)];
  for(const f of files.sort())hash.update(f).update('\0').update(readFileSync(join(base,f))).update('\0');
  return hash.digest('hex');
}
function invocation(p,state,t,condition){
  const prompt=taskPrompt(t);
  if(p.host==='codex')return {args:['--ask-for-approval','never','exec','--json','--ephemeral','--skip-git-repo-check',
    '--sandbox','read-only','--web-search','disabled','--no-subagents','--no-read-memories','--model',p.model,
    ...(p.effort?['--effort',p.effort]:[]),...(p.tier?['--service-tier',p.tier]:[]),prompt]};
  if(p.host==='claude'){
    const allowed=['Skill','Read',...(condition==='routed'?['Bash(node "'+entry.replaceAll('\\','/')+'" search --cached --json --compact -- *)']:[])];
    return {args:['-p','--bare','--restricted','--no-session-persistence','--output-format','stream-json','--verbose',
      '--model',p.model,...(p.effort?['--effort',p.effort]:[]),'--max-turns','8',
      ...(p.maxBudgetUsd?['--max-budget-usd',String(p.maxBudgetUsd)]:[]),
      '--permission-mode','dontAsk','--tools',condition==='native'?'Skill,Read':'Skill,Read,Bash',
      '--allowedTools',...allowed,'--strict-mcp-config','--append-system-prompt',state.guidance,
      '--add-dir',state.extra,...(state.library?['--add-dir',state.library]:[]),'--',prompt]};
  }
  return {args:p.args,stdin:JSON.stringify({schema:1,type:'trial',task:t.id,condition,model:p.model,effort:p.effort,
    cwd:state.cwd,guidance:state.guidance,prompt,router:condition==='routed'?entry:null})+'\n'};
}
async function executableVersion(p,state,cfg){
  if(p.host==='jsonl')return p.version;
  const r=await runProcess(p.bin,['--version'],{cwd:state.cwd,env:state.env,timeoutMs:Math.min(cfg.timeoutMs,15000),maxBytes:4096});
  const pattern=p.host==='codex'?/\bcodex(?:-cli)?\s+(\d+\.\d+\.\d+(?:[-.a-zA-Z0-9]+)?)/i:/\b(\d+\.\d+\.\d+(?:[-.a-zA-Z0-9]+)?)\b/;
  const version=pattern.exec(r.text)?.[1];
  if(r.status!=='ok'||!version)throw Error('Provider version unavailable');
  return version;
}
function available(p){
  try{return !!p.bin&&lstatSync(realpathSync(p.bin)).isFile();}catch{return false;}
}
function emptyRow(trial,status,wallMs=null,providerInvoked=true){
  return {...trial,providerInvoked,status,success:false,schema:false,checks:{},wallMs,
    ...emptyUsage(),tokens:null,usageIssue:'missing',estimatedUsd:null,modelMatch:null,modelsReported:0,
    routerObserved:null,specialistObserved:null,expectedSkillObserved:null,observedSkillCount:null};
}
async function runTrial(p,state,trial,cfg,known,mode){
  const t=taskById(trial.task);
  const env={...state.env};
  if(mode==='live'){
    const key=secretName[p.host];
    if(process.env[key])env[key]=process.env[key];
  }
  const call=invocation(p,state,t,trial.condition);
  const r=await runProcess(p.bin,call.args,{cwd:state.cwd,env,stdin:call.stdin,timeoutMs:cfg.timeoutMs});
  let result;
  try{result=parseProvider(p.host,r.text,p.model,known);}catch{return emptyRow(trial,r.status==='ok'?'invalid-events':r.status,r.wallMs);}
  const status=r.status!=='ok'?r.status:result.providerError?'process-error':result.modelMatch===false?'model-mismatch':null;
  const scored=status?{success:false,schema:false,checks:{}}:grade(t,result.result);
  const u=result.usage;
  return {...trial,providerInvoked:true,...scored,status:status??(scored.success?'ok':'wrong'),wallMs:r.wallMs,
    ...u,tokens:u.input==null||u.output==null?null:u.input+u.output,usageIssue:result.usageIssue,
    estimatedUsd:priceEstimate(u,p.rates,result.modelMatch),modelMatch:result.modelMatch,modelsReported:result.modelsReported,
    routerObserved:result.routerObserved,specialistObserved:result.observationAvailable?result.skills.length>0:null,
    expectedSkillObserved:result.observationAvailable&&t.skill?result.skills.includes(t.skill):null,
    observedSkillCount:result.observationAvailable?result.skills.length:null};
}
async function preflight(cfg,entries,root){
  const results={};
  for(const p of cfg.profiles){
    if(p.host!=='codex'){results[p.id]={status:'not-supported',reason:'Codex local debug discovery only'};continue;}
    if(!available(p)){results[p.id]={status:'unavailable'};continue;}
    const arms={};let version;
    for(const condition of ['native','routed']){
      const dir=folder(join(root,'profile-'+Object.keys(results).length+'-'+condition));
      try{
        const state=prepareTrial(dir,condition,p.host,entries);
        version??=await executableVersion(p,state,cfg);
        const r=await runProcess(p.bin,['debug','prompt-input','Inspect available skills without choosing one.'],
          {cwd:state.cwd,env:state.env,timeoutMs:cfg.timeoutMs,maxBytes:16*1024*1024});
        if(r.status!=='ok'){arms[condition]={status:r.status};continue;}
        const render=JSON.parse(r.text);
        const sections=render.flatMap(m=>m.content??[]).map(c=>c.text??'')
          .filter(s=>s.includes('<skills_instructions>')).join('\n');
        if(!sections)throw Error('Unknown prompt format');
        const visible=entries.filter(s=>sections.includes(s.name)).map(s=>s.name);
        const router=sections.includes('skilltree-router');
        const expected=condition==='native'?!router&&visible.length>0:router&&visible.length===0;
        arms[condition]={status:expected?'ok':'visibility-mismatch',routerVisible:router,visibleSkills:visible.length,
          visibleTargetSkills:entries.filter(s=>tasks.some(t=>t.skill===s.name)&&visible.includes(s.name)).length,
          discoveryBytes:Buffer.byteLength(sections)};
      }catch{arms[condition]={status:'invalid-events'};}
      finally{rmSync(dir,{recursive:true,force:true});}
    }
    results[p.id]={version:version??null,status:Object.values(arms).every(a=>a.status==='ok')?'ok':'failed',arms};
  }
  return results;
}
export async function benchmark(raw,{mode='plan',maxCalls=null}={}){
  if(!['plan','preflight','live','simulate'].includes(mode))throw Error('Invalid benchmark mode');
  const cfg=configuration(raw),plan=schedule(cfg),entries=corpus(cfg.distractors);
  const provenance={schema:1,suite:SUITE,suiteSha256:suiteHash(),corpusSha256:corpusHash(entries),codeSha256:sourceHash(),
    generatedAt:new Date().toISOString(),node:process.version,platform:platform(),arch:arch(),
    evidence:mode==='live'?'live-provider-trials':mode==='simulate'?'synthetic-runner-not-model-evidence':mode==='preflight'?'local-discovery-only':'plan-only',
    seed:cfg.seed,repeats:cfg.repeats,distractors:cfg.distractors,fixtureSkills:entries.length,
    timeoutMs:cfg.timeoutMs,profiles:cfg.profiles.map(p=>portableProfile(p)),
    conditions:{native:'Same synthetic skills exposed to native discovery; no SkillTree',routed:'Same synthetic skills outside native discovery; local SkillTree router plus relevance guidance'},
    usage:'Total input includes cache read/write where applicable; output includes reasoning. Null is unavailable, not zero.',
    costs:'Optional USD estimates use only user-supplied dated rates per million, not provider billed invoices.',
    inference:'Within-profile routed minus native; randomized paired order with balanced alternation; no causal cross-model claim.'};
  if(mode==='plan')return {provenance,plannedCalls:plan.length,executedCalls:0,plan,trials:[]};
  if(mode==='live'||mode==='simulate'){
    if(!int(maxCalls,1,trialLimit)||maxCalls<plan.length)throw Error('Provide --max-calls covering the whole paired plan; no calls started');
    if(mode==='simulate'&&cfg.profiles.some(p=>p.host!=='jsonl'||!p.synthetic))throw Error('Simulation requires declared synthetic JSONL profiles');
    if(mode==='live'&&cfg.profiles.some(p=>p.synthetic))throw Error('Synthetic profiles cannot be used for live runs');
    for(const p of cfg.profiles){
      if(!available(p))throw Error('Provider executable unavailable for '+p.id+'; no calls started');
      if(mode==='live'&&p.host!=='jsonl'&&!process.env[secretName[p.host]]?.trim())
        throw Error('Provide '+secretName[p.host]+' for explicitly authorized API evaluation; no calls started');
    }
  }
  const root=makeScratch();
  try{
    if(mode==='preflight')return {provenance,plannedCalls:plan.length,executedCalls:0,preflight:await preflight(cfg,entries,root),trials:[]};
    const versions={};
    for(const [i,p] of cfg.profiles.entries()){
      const dir=folder(join(root,'version-'+i)),state={cwd:dir,env:environment(dir)};
      versions[p.id]=await executableVersion(p,state,cfg); // fail early before any billed call
      rmSync(dir,{recursive:true,force:true});
    }
    provenance.profiles=cfg.profiles.map(p=>portableProfile(p,versions[p.id]));
    const known=entries.map(s=>s.name),rows=[];
    for(const [i,trial] of plan.entries()){
      const p=cfg.profiles.find(x=>x.id===trial.profile),dir=folder(join(root,'trial-'+i));
      try{
        const state=prepareTrial(dir,trial.condition,p.host,entries);
        rows.push(await runTrial(p,state,trial,cfg,known,mode));
      }catch{
        // Keep a paired failure record instead of dropping an expensive prior
        // arm if local fixture preparation or orchestration becomes unavailable.
        rows.push(emptyRow(trial,'unavailable',null,false));
      }finally{rmSync(dir,{recursive:true,force:true});}
    }
    return {provenance,plannedCalls:plan.length,executedCalls:rows.filter(r=>r.providerInvoked).length,plan,trials:rows,summary:summarize(rows)};
  }finally{rmSync(root,{recursive:true,force:true});}
}
async function main(){
  const {values:f}=parseArgs({options:{config:{type:'string'},out:{type:'string'},preflight:{type:'boolean'},
    live:{type:'boolean'},simulate:{type:'boolean'},'max-calls':{type:'string'},help:{type:'boolean',short:'h'}}});
  if(f.help){console.log(help);return;}
  if(!f.config)throw Error('Provide --config FILE; see --help');
  if([f.preflight,f.live,f.simulate].filter(Boolean).length>1)throw Error('Choose one execution mode');
  const mode=f.live?'live':f.simulate?'simulate':f.preflight?'preflight':'plan';
  if(f.out&&lstatSync(resolve(f.out),{throwIfNoEntry:false}))throw Error('Output path already exists; refusing overwrite');
  const raw=JSON.parse(readFileSync(resolve(f.config),'utf8'));
  const output=await benchmark(raw,{mode,maxCalls:f['max-calls']==null?null:Number(f['max-calls'])});
  const text=JSON.stringify(output,null,2)+'\n';
  if(f.out){writeFileSync(resolve(f.out),text,{flag:'wx',mode:0o600});console.log('Redacted benchmark report written.');}
  else process.stdout.write(text);
}
// Exported helpers are useful in test runners without invoking the CLI.
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)
  try{await main();}catch(e){
    // Never echo raw provider output, secrets or malformed JSON input.
    const message=e instanceof SyntaxError?'Malformed JSON or options':String(e.message);
    console.error('Model benchmark:',message);process.exitCode=1;
  }
