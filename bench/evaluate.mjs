import {readFileSync,mkdirSync,writeFileSync,realpathSync,mkdtempSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {runLive} from './live.mjs';
import {summarize} from './stats.mjs';
import {analyzeScale,render,selection} from './scale.mjs';
import {saveReport} from './report.mjs';
import {tokenizer} from './o200k.mjs';
import {measureCommands,measuredReport} from './measured.mjs';

const directory=flags=>resolve(flags.out||'.skilltree-eval');
const json=file=>JSON.parse(readFileSync(file,'utf8').replace(/^\uFEFF/,''));
function finish(data,dir){
  saveReport(data,dir);
  return {kind:data.kind,output:dir,...(data.points?{sizes:data.points.length,largest:data.points.at(-1)}:{conditions:data.stats.byCondition})};
}
export function report(file,flags){
  if(!file)throw Error('Supply results.json or trials.jsonl');
  const data=file.endsWith('.jsonl')?{kind:'live',host:flags.host??'imported',model:flags.model??'unspecified',
    trials:readFileSync(file,'utf8').trim().split(/\r?\n/).map(s=>JSON.parse(s))}:json(file);
  if(data.kind==='live')data.stats=summarize(data.trials);
  else if(!['offline','counted'].includes(data.kind)||!data.points?.length)throw Error('No measurements to report');
  return finish(data,directory(flags));
}
export async function evaluate(rows,flags){
  if(!rows.length)throw Error('Initialize a skill collection first');
  const seed=Number(flags.seed??117);
  if(!Number.isSafeInteger(seed))throw Error('Seed must be an integer');
  const out=directory(flags);
  if(flags.scaling){
    if(flags.live||flags.pilot||flags.preflight||flags.host&&flags.host!=='codex')
      throw Error('Scaling uses the offline Codex renderer only');
    const count=flags.vocab?tokenizer(resolve(flags.vocab)).count:undefined;
    if(flags.renders&&count)throw Error('Token counting requires fresh Codex renders. Omit --renders.');
    const work=flags.work?resolve(flags.work):flags.renders?null:mkdtempSync(join(tmpdir(),'skilltree-scale-'));
    if(work)console.error('Private rendering directory:',work);
    const raw=flags.renders?json(flags.renders):await render(rows,{work,bin:flags.bin??'codex',seed,count});
    if(raw.schema!==2)throw Error('Use the matching v2 render export');
    mkdirSync(out,{recursive:true});
    writeFileSync(join(out,'renders.json'),JSON.stringify(raw,null,2)+'\n');
    if(count){
      const calls=await measureCommands(rows,{work,seed,count});
      writeFileSync(join(out,'lookups.json'),JSON.stringify(calls,null,2)+'\n');
      return finish(measuredReport(raw,calls),out);
    }
    if(raw.encoding)throw Error('Use report on counted results.json or replay the counts with bench/verify.mjs.');
    return finish(analyzeScale(rows,raw),out);
  }
  if(!flags.pilot)throw Error('Choose --pilot or --scaling');
  const host=flags.host??'codex';
  const size=Number(flags.size??Math.min(10,rows.length));
  const repeats=Number(flags.repeats??1);
  const work=flags.live||flags.preflight?realpathSync(flags.work||mkdtempSync(join(tmpdir(),'skilltree-pilot-'))):undefined;
  if(work)console.error('Private pilot directory:',work);
  const result=await runLive(selection(rows,seed),{host,bin:flags.bin,model:flags.model,work,seed,
    size,repeats,preflight:flags.preflight,live:flags.live});
  if(!result.live)return {...result,work};
  return {...finish({...result,kind:'live',stats:summarize(result.trials)},out),work};
}
