import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {template} from '../lib/adapters.mjs';
import {buildRouter} from '../lib/rank.mjs';
import {panel,unrelated} from './panel.mjs';
import {extras} from './extras.mjs';

export const compact = matches => JSON.stringify(matches.map(({name,path})=>({name,path})));

export function compareLogs(host,native,routed) {
  if(!['codex','claude'].includes(host))throw Error('Expected codex or claude');
  const records=[];
  for(const [condition,text] of Object.entries({native,routed})){
    const input=text.trim();
    const results=host==='codex' ? input.split(/\r?\n/).map(s=>JSON.parse(s)) : [JSON.parse(input)];
    if(results.some(r=>r.type==='turn.failed'||r.type==='error'||r.is_error)) throw Error('Failed trial');
    const completed=results.filter(r=>host==='codex'?r.type==='turn.completed':r.type==='result');
    if(!completed.length)throw Error('No completed usage in '+condition);
    for(const {usage:u} of completed){
      const extra=host==='claude'?(u.cache_creation_input_tokens??0)+(u.cache_read_input_tokens??0):0;
      records.push(JSON.stringify({host,model:'as supplied',task:'trial',repeat:1,condition,
        input:u.input_tokens+extra,output:u.output_tokens}));
    }
  }
  return compareUsage(records.join('\n'));
}

function counter(){
  const require=createRequire(import.meta.url);
  try {
    const enc=require('js-tiktoken').getEncoding('o200k_base');
    return {method:'o200k_base offline count', count:s=>enc.encode(s,[],[]).length};
  } catch(e) {
    if(e.code!=='MODULE_NOT_FOUND') throw e;
    return {method:'estimate only: UTF-8 bytes / 4, rounded up', count:s=>Math.ceil(Buffer.byteLength(s)/4)};
  }
}
function section(file){
  const items=JSON.parse(readFileSync(file,'utf8').replace(/^\uFEFF/,''));
  const text=items.flatMap(m=>m.content??[]).map(c=>c.text??'')
    .filter(t=>t.includes('<skills_instructions>')).join('\n');
  if(!text) throw Error('Missing skills section in Codex debug export');
  return text;
}
const mean = a=>Math.round(a.reduce((x,y)=>x+y,0)/a.length);
const savings = (a,b)=>a ? Math.round(1000*(a-b)/a)/10 : null;
export function tokenStudy(rows,config={},global=false,files=[]){
  const {method,count}=counter();
  const router=buildRouter(rows,config);
  const mode=config.mode ?? 'adaptive';
  if(mode==='vector') throw Error('Token study requires a lexical mode.');
  const names=new Set(rows.map(r=>r.name));
  const tasks=[...panel,...extras].filter(([, , ...a])=>a.some(n=>names.has(n))).map(a=>a[0]);
  const adapter=template('codex',global);
  const command=adapter.split('\n').find(l=>l.trim().startsWith('node ')).trim();
  const samples=[...tasks,...unrelated].map(q=>{
    const shortlist=compact(router(q,{mode}));
    return count(command.replace('QUERY',q.replace(/[^\p{L}\p{N} -]/gu,' ')))+count(shortlist);
  });
  const overhead=count(adapter)+mean(samples);
  const summary={method,mode,skills:rows.length,tests:samples.length,positiveTasks:tasks.length,
    adapterTokens:count(adapter),meanCommandAndResults:mean(samples),meanRoutingOverhead:overhead,
    scope:'Historical v0.6.1 adapter, one routing call; new automatic guidance is not measured. Excludes shared prompt, specialist body, model response and protocol. No billed usage.'};
  if(files.length){
    if(files.length!==3)throw Error('Pass native, router-only and coexistence prompt exports in order.');
    const [base,only,both]=files.map(section);
    if(base.includes('skilltree-router')||![only,both].every(s=>s.includes('skilltree-router')))
      throw Error('Check adapter visibility in prompt exports.');
    const measure=s=>({bytes:Buffer.byteLength(s),entries:(s.match(/\(file: /g)||[]).length,tokens:count(s)});
    const a=count(base), b=count(only)+overhead, c=count(both)+overhead;
    summary.codex={native:measure(base),routerOnly:measure(only),coexist:measure(both),
      nativeTokens:a,routerOnlyWithLookup:b,coexistWithLookup:c,
      routerOnlySavingsPct:savings(a,b),coexistSavingsPct:savings(a,c)};
  } else {
    const raw=count(rows.map(r=>r.name+' '+r.path).join('\n'));
    summary.hypothetical={uncappedAllNamesAndPaths:raw,warning:'Native hosts can truncate skill lists. Supply three Codex prompt exports for a rendered comparison.'};
  }
  return summary;
}

// One record per host-reported turn. Input includes any cached tokens.
export function compareUsage(text){
  const pairs=new Map();
  for(const line of text.trim().split(/\r?\n/)){
    const {host,model,task,repeat,condition,input,output}=JSON.parse(line);
    if(![host,model,task].every(s=>typeof s==='string'&&s.trim())||
       !['native','routed'].includes(condition)||![repeat,input,output].every(n=>Number.isSafeInteger(n)&&n>=0))
      throw Error('Invalid usage record');
    const key=JSON.stringify([host,model,task,repeat]);
    if(!pairs.has(key)) pairs.set(key,{native:[],routed:[]});
    pairs.get(key)[condition].push({input,output});
  }
  const totals={native:{input:0,output:0},routed:{input:0,output:0}};
  for(const pair of pairs.values())for(const k of Object.keys(totals)){
    if(!pair[k].length)throw Error('Unpaired usage record');
    for(const r of pair[k]){totals[k].input+=r.input;totals[k].output+=r.output;}
  }
  for(const t of Object.values(totals))t.total=t.input+t.output;
  return {pairs:pairs.size,...totals,savingsPct:savings(totals.native.total,totals.routed.total)};
}
