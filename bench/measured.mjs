import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdirSync,writeFileSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {DatabaseSync} from 'node:sqlite';
import {scan,list} from '../lib/catalog.mjs';
import {template} from '../lib/adapters.mjs';
import {selection} from './scale.mjs';
import {trials,controls} from './cases.mjs';
import {panel,unrelated} from './panel.mjs';
import {extras} from './extras.mjs';
import {sha256} from './o200k.mjs';

const cli=fileURLToPath(new URL('../skilltree.mjs',import.meta.url));
const exec=promisify(execFile);
const mean=xs=>xs.reduce((a,b)=>a+b,0)/xs.length;
const rounded=x=>Number(x.toFixed(2));
export const sizesFor=n=>[...new Set([10,25,50,100,250,500,1000,2000,n].filter(i=>i<=n))];

export async function measureCommands(rows,{work,seed=117,count,parallel=2}){
  const ordered=selection(rows,seed);
  const sizes=sizesFor(rows.length);
  const first=new Set(ordered.slice(0,sizes[0]).map(r=>r.name));
  const targets=trials.slice(0,8).filter(t=>first.has(t[2]));
  if(!targets.length)throw Error('No target skills for this benchmark');
  const adapter=template('codex');
  const command=adapter.split('\n').find(l=>l.trim().startsWith('node ')).trim();
  const data={seed,sha256,encoding:'o200k_base',adapterTokens:count(adapter),sizes:[],node:process.version};
  for(const size of sizes){
    const subset=ordered.slice(0,size);
    const names=new Set(subset.map(r=>r.name));
    const cwd=join(work,'lookups',String(size)),dir=join(cwd,'.skilltree');
    mkdirSync(dir,{recursive:true});
    const config={roots:subset.map(r=>dirname(r.path)),cacheMs:3600000};
    writeFileSync(join(dir,'config.json'),JSON.stringify(config),{flag:'wx'});
    const db=new DatabaseSync(join(dir,'index.sqlite'));
    try{
      scan(db,config.roots,config);
      const paths=new Set(list(db).map(r=>r.path));
      if(paths.size!==size || subset.some(r=>!paths.has(r.path)))throw Error('Catalog membership changed. Refresh and retry.');
    }finally{db.close();}
    const questions=[...targets,...controls.map(q=>[q,null])];
    const scaleCount=questions.length;
    if(size===rows.length)questions.push(...[...panel,...extras].filter(([, , ...a])=>a.some(n=>names.has(n))),...unrelated.map(q=>[q,null]));
    let next=0;
    const records=[];
    async function worker(){
      while(next<questions.length){
        const id=next++;
        const [q,,...answers]=questions[id];
        const query=q.replace(/[^\p{L}\p{N} -]/gu,' ').trim().replace(/\s+/g,' ');
        const {stdout}=await exec(process.execPath,[cli,'search','--json','--compact','--',...query.split(' ')],{cwd,windowsHide:true,timeout:120000});
        const matches=JSON.parse(stdout);
        const hit=answers.length?matches.some(r=>answers.includes(r.name)):matches.length===0;
        records[id]={id,positive:!!answers.length,hit,commandTokens:count(command.replace('QUERY',query)),outputTokens:count(stdout)};
      }
    }
    await Promise.all(Array.from({length:parallel},worker));
    data.sizes.push({size,scaleCount,records});
    writeFileSync(join(work,'lookups.json'),JSON.stringify(data,null,2)+'\n');
    console.error(size,records.length,'CLI lookups');
  }
  return data;
}

export function measuredReport(raw,lookups){
  const {sizes,adapterTokens}=lookups;
  if(raw.encoding!==lookups.encoding||raw.seed!==lookups.seed||lookups.sha256!==sha256||raw.encoding!=='o200k_base'||!Number.isSafeInteger(adapterTokens)||adapterTokens<=0)
    throw Error('Mismatched inputs or vocabulary');
  const get=c=>raw.results.find(r=>r.condition===c);
  const baseline=get('baseline'),routed=get('routed'),both=get('both');
  if(!routed?.router||baseline?.router!==false||routed.entries!==baseline.entries+1||
    raw.results.some(r=>!Number.isSafeInteger(r.tokens)||r.tokens<=0)||sizes.map(s=>s.size).join()!==sizesFor(raw.count).join())
    throw Error('Incomplete or invalid measurements');
  const summarize=(records,native)=>{
    if(!records.length||records.some(r=>!Number.isSafeInteger(r.commandTokens)||!Number.isSafeInteger(r.outputTokens)||r.commandTokens<=0||r.outputTokens<=0))throw Error('Invalid lookup');
    const totals=records.map(r=>routed.tokens+adapterTokens+r.commandTokens+r.outputTokens);
    const avg=mean(totals);
    return {calls:records.length,nativeTokens:native.tokens,routedTokens:rounded(avg),
      min:Math.min(...totals),max:Math.max(...totals),reductionPct:Number((100*(1-avg/native.tokens)).toFixed(1)),
      positives:records.filter(r=>r.positive).length,hits:records.filter(r=>r.positive&&r.hit).length,
      controls:records.filter(r=>!r.positive).length,falsePositives:records.filter(r=>!r.positive&&!r.hit).length};
  };
  const points=sizes.map(({size,scaleCount,records})=>{
    const native=raw.results.find(r=>r.condition==='native'&&r.size===size);
    if(!native||native.router||native.entries<=baseline.entries||native.entries>size+baseline.entries||
       records.length<scaleCount||records.some((r,i)=>r.id!==i))throw Error('Invalid native render or incomplete commands');
    return {size,visibleNative:native.entries-baseline.entries,...summarize(records.slice(0,scaleCount),native)};
  });
  const last=sizes.at(-1),extra=last.records.slice(last.scaleCount);
  return {kind:'counted',encoding:lookups.encoding,client:raw.client,platform:raw.platform,seed:raw.seed,
    adapterTokens,routerSectionTokens:routed.tokens,baselineTokens:baseline.tokens,coexistVisible:both?.router,
    positives:points[0].positives,controls:points[0].controls,points,
    expanded:extra.length?summarize(extra,{tokens:points.at(-1).nativeTokens}):null};
}
