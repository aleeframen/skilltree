import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdirSync,writeFileSync,realpathSync,existsSync,readdirSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {homedir} from 'node:os';
import {trials,controls} from './cases.mjs';
import {template} from '../lib/adapters.mjs';
import {buildRouter} from '../lib/rank.mjs';
import {compact} from './tokens.mjs';

const exec=promisify(execFile);
export function selection(rows,seed=117){
  const pool=[...rows].sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
  for(let i=pool.length-1;i>0;i--){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    const j=seed%(i+1);
    [pool[i],pool[j]]=[pool[j],pool[i]];
  }
  const anchors=new Set(trials.slice(0,8).map(t=>pool.find(r=>r.name===t[2])).filter(Boolean));
  return [...anchors,...pool.filter(r=>!anchors.has(r))];
}

function nativeFiles(root,paths){
  if(!existsSync(root))return;
  for(const e of readdirSync(root,{withFileTypes:true})){
    const p=join(root,e.name);
    if(e.isDirectory()&&!['.git','node_modules','.venv'].includes(e.name))nativeFiles(p,paths);
    if(e.isFile()&&e.name==='SKILL.md')paths.add(realpathSync.native(p));
  }
}
export function measureSection(items,count){
  const text=items.flatMap(x=>x.content??[]).map(x=>x.text??'').filter(x=>x.includes('<skills_instructions>')).join('\n');
  if(!text)throw Error('No rendered Codex skill section');
  const entries=(text.match(/\(file: /g)||[]).length;
  if(!entries)throw Error('Unknown Codex listing format');
  return {bytes:Buffer.byteLength(text),entries,router:text.includes('skilltree-router'),
    ...(count?{tokens:count(text)}:{})};
}

// Mask all user entries, then rebuild each native collection as project
// metadata. A cap on native discovery can apply before filtering by config.
export async function render(rows,{bin,work,seed=117,parallel=3,count}){
  const root=join(homedir(),'.agents','skills');
  if(!rows.length)throw Error('Empty index');
  const ordered=selection(rows,seed);
  const paths=new Set();
  nativeFiles(root,paths);
  const sizes=[...new Set([10,25,50,100,250,500,1000,2000,rows.length].filter(i=>i<=rows.length))];
  const plans=[['baseline',0],['routed',0],...sizes.map(n=>['native',n]),['both',rows.length]];
  const out={schema:2,seed,count:rows.length,platform:process.platform,results:[]};
  if(count)out.encoding='o200k_base';
  const dest=resolve(work);
  mkdirSync(dest,{recursive:true});
  const scratch=join(dest,'profiles');
  mkdirSync(scratch);
  let cursor=0;
  async function worker(){
    while(cursor<plans.length){
      const id=cursor++;
      const [condition,size]=plans[id];
      const dir=join(scratch,String(id).padStart(2,'0'));
      const home=join(dir,'home'),project=join(dir,'repo');
      mkdirSync(project,{recursive:true});mkdirSync(home);
      const lines=[...paths].map(p=>'[[skills.config]]\npath = '+JSON.stringify(p)+'\nenabled = false\n');
      for(const [i,row] of ordered.slice(0,size).entries()){
        const folder=join(project,'.agents','skills',/^[a-z0-9][a-z0-9_-]{0,127}$/i.test(row.name)
          && !/^(con|prn|aux|nul|com\d|lpt\d|skilltree-router)$/i.test(row.name)?row.name:'fixture-'+i);
        mkdirSync(folder,{recursive:true});
        writeFileSync(join(folder,'SKILL.md'),'---\nname: '+JSON.stringify(row.name)+'\ndescription: '+JSON.stringify(row.description)+'\n---\nLocal benchmark fixture.\n',{flag:'wx'});
      }
      writeFileSync(join(home,'config.toml'),lines.join('\n'));
      const adapter=['both','routed'].includes(condition);
      if(adapter){
        const folder=join(project,'.agents','skills','skilltree-router');
        mkdirSync(folder,{recursive:true});
        writeFileSync(join(folder,'SKILL.md'),template('codex'),{flag:'wx'});
      }
      const opts={cwd:project,env:{...process.env,CODEX_HOME:home},windowsHide:true,timeout:360000,maxBuffer:8388608};
      if(id===0)out.client=(await exec(bin,['--version'],opts)).stdout.trim();
      const {stdout}=await exec(bin,['debug','prompt-input','Pick a skill for Roblox data storage.'],opts);
      const x=measureSection(JSON.parse(stdout),count);
      if(adapter!==x.router && condition!=='both')throw Error('Router visibility mismatch for '+condition);
      out.results.push({condition,size,...x});
      writeFileSync(join(dest,'renders.json'),JSON.stringify(out,null,2));
      console.error(condition,size,x.bytes,x.entries);
    }
  }
  await Promise.all(Array.from({length:parallel},worker));
  return out;
}

const mean=xs=>Math.round(xs.reduce((a,b)=>a+b,0)/xs.length);
const reduction=(a,b)=>Number((100*(a-b)/a).toFixed(1));
const ms=n=>Number(n.toFixed(3));
const bytes=s=>Buffer.byteLength(s,'utf8');

export function analyzeScale(rows,raw){
  const ordered=selection(rows,raw.seed);
  const by=condition=>raw.results.find(r=>r.condition===condition);
  const base=by('baseline'), routed=by('routed'), both=by('both');
  const native=raw.results.filter(r=>r.condition==='native').sort((a,b)=>a.size-b.size);
  if(raw.count!==rows.length || !base || !routed || !both || native.at(-1)?.size!==rows.length
      || base.router || !routed.router || routed.entries!==base.entries+1)
    throw Error('Mismatched or incomplete Codex renders');
  const adapter=template('codex');
  const command=adapter.split('\n').find(l=>l.trim().startsWith('node ')).trim();
  const anchor=new Set(ordered.slice(0,native[0].size).map(r=>r.name));
  const tasks=trials.slice(0,8).filter(t=>anchor.has(t[2]));
  if(!tasks.length)throw Error('No benchmark anchors installed');
  const points=native.map(n=>{
    if(n.router || n.entries>base.entries+n.size || n.entries<=base.entries)
      throw Error('Unexpected native listing for '+n.size);
    const subset=ordered.slice(0,n.size);
    const start=performance.now(), route=buildRouter(subset);
    const buildMs=ms(performance.now()-start);
    const prompts=[...tasks.map(t=>t[0]),...controls];
    const ask=q=>route(q,{mode:'adaptive',limit:3});
    const responses=prompts.map(ask);
    const calls=prompts.map((q,i)=>bytes(command.replace('QUERY',q.replace(/[^\p{L}\p{N} -]/gu,' ')))+bytes(compact(responses[i]))+1);
    const times=[];
    for(let rep=0;rep<5;rep++) for(const q of prompts){
      const t=performance.now();ask(q);times.push(performance.now()-t);
    }
    times.sort((a,b)=>a-b);
    const lookupBytes=bytes(adapter)+mean(calls);
    const routedBytes=routed.bytes+lookupBytes;
    return {size:n.size,visibleNative:n.entries-base.entries,nativeBytes:n.bytes,routedBytes,lookupBytes,
      reductionPct:reduction(n.bytes,routedBytes),nativeTokenEstimate:Math.ceil(n.bytes/4),
      routedTokenEstimate:Math.ceil(routedBytes/4),buildMs,warmP95Ms:ms(times[Math.ceil(times.length*.95)-1]),
      hits:tasks.filter((t,i)=>responses[i].some(r=>t.slice(2).includes(r.name))).length,
      falsePositives:responses.slice(tasks.length).filter(a=>a.length).length};
  });
  const last=points.at(-1);
  return {kind:'offline',client:raw.client,platform:raw.platform,seed:raw.seed,positives:tasks.length,controls:controls.length,
    measured:'UTF-8 bytes of local Codex skills sections plus one modeled invocation. Token estimates use bytes / 4. No live usage.',
    baselineBytes:base.bytes,routerSectionBytes:routed.bytes,adapterBytes:bytes(adapter),
    coexistRouterVisible:both.router,coexistSectionBytes:both.bytes,
    coexistBytes:both.router?both.bytes+last.lookupBytes:null,
    coexistReductionPct:both.router?reduction(last.nativeBytes,both.bytes+last.lookupBytes):null,
    points};
}
