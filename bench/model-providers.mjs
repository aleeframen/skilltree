import {spawn} from 'node:child_process';

const integer=n=>Number.isSafeInteger(n)&&n>=0;
const fields=['input','output','cached','cacheWrite','reasoning'];
export const emptyUsage=()=>Object.fromEntries(fields.map(k=>[k,null]));
function optional(n){if(n==null)return null;if(!integer(n))throw Error('Invalid token count');return n;}
function checkUsage(u){
  for(const key of fields)u[key]=optional(u[key]);
  const {input,output,cached,cacheWrite,reasoning}=u;
  if(input!=null&&((cached??0)+(cacheWrite??0)>input)||output!=null&&reasoning!=null&&reasoning>output)
    throw Error('Inconsistent usage breakdown');
  if(input!=null&&output!=null&&!integer(input+output))throw Error('Token count overflow');
  return u;
}
export function normalizeUsage(host,u={}){
  if(!u||typeof u!=='object'||Array.isArray(u))throw Error('Invalid usage');
  if(host==='codex')return checkUsage({
    input:u.input_tokens,output:u.output_tokens,cached:u.cached_input_tokens,
    // Codex reports cached tokens as an input subset; it has no separate
    // cache-write category in the documented CLI turn summary.
    cacheWrite:0,reasoning:u.reasoning_output_tokens
  });
  if(host==='claude'){
    const fresh=optional(u.input_tokens),cached=optional(u.cache_read_input_tokens),
      cacheWrite=optional(u.cache_creation_input_tokens);
    // Unlike Codex, Claude's input_tokens excludes cache read/write. Don't
    // assume missing counters mean zero: the total is unknown in that case.
    const total=fresh!=null&&cached!=null&&cacheWrite!=null?fresh+cached+cacheWrite:null;
    return checkUsage({input:total,output:u.output_tokens,cached,cacheWrite,
      reasoning:u.output_tokens_details?.thinking_tokens??u.reasoning_output_tokens});
  }
  if(host==='jsonl')return checkUsage(Object.fromEntries(fields.map(k=>[k,u[k]])));
  throw Error('Unsupported host');
}

function events(text){
  if(typeof text!=='string'||!text.trim())throw Error('Missing events');
  return text.trim().split(/\r?\n/).map(line=>{
    const e=JSON.parse(line);
    if(!e||typeof e!=='object'||Array.isArray(e))throw Error('Invalid JSONL event');
    return e;
  });
}
const safeName=s=>typeof s==='string'&&/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,119}$/.test(s);
function observed(calls,known){
  let router=false;
  const skills=new Set();
  for(const {tool,data} of calls){
    const raw=typeof data==='string'?data:JSON.stringify(data??'');
    // Only inspect tool calls, never model prose or tool outputs. Search calls
    // are not evidence of loading a specialist. Attempted reads/skill use are
    // evidence of selection, not necessarily successful execution.
    if(/(?:^|[/\\\s"])skilltree\.mjs["\s]+(?:--\S+\s+)*search\b/i.test(raw))router=true;
    const isSkill=/^skill(?:[. _-]?use)?$/i.test(tool??'');
    for(const name of known){
      if(isSkill&&new RegExp('(?:^|[^a-z0-9_-])'+name+'(?:$|[^a-z0-9_-])','i').test(raw)||
        raw.replaceAll('\\','/').includes('/'+name+'/SKILL.md')||
        raw.replaceAll('\\','/').includes(name+'/SKILL.md'))skills.add(name);
    }
  }
  return {routerObserved:router,skills:[...skills].sort(),observationAvailable:true};
}
function modelState(models,requested){
  const ids=[...new Set(models.filter(safeName))];
  if(!ids.length)return {modelMatch:null,modelsReported:0};
  // Do not save arbitrary provider-controlled strings. An alias or fallback
  // that differs from the requested exact ID is marked incomparable.
  return {modelMatch:ids.length===1&&ids[0]===requested,modelsReported:ids.length};
}
export function parseProvider(host,text,requested,known=[]){
  const ev=events(text);
  let terminal,result,usage,calls=[],models=[],error=false,observation;
  if(host==='codex'){
    const ends=ev.filter(e=>e.type==='turn.completed'||e.type==='turn.failed');
    if(ends.length!==1)throw Error('Missing or duplicate terminal event');
    terminal=ends[0];usage=terminal.usage;
    const completed=ev.filter(e=>e.type==='item.completed').map(e=>e.item).filter(Boolean);
    result=completed.findLast(i=>i.type==='agent_message')?.text;
    calls=completed.filter(i=>['command_execution','mcp_tool_call','tool_call'].includes(i.type))
      .map(i=>({tool:i.tool??i.name??i.type,data:i.command??i.arguments??i.input??''}));
    models=ev.filter(e=>['thread.started','turn.started','turn.completed'].includes(e.type)).map(e=>e.model);
    error=terminal.type==='turn.failed'||ev.some(e=>e.type==='error'||e.is_error===true);
  }else if(host==='claude'){
    const ends=ev.filter(e=>e.type==='result');
    if(ends.length!==1)throw Error('Missing or duplicate terminal event');
    terminal=ends[0];usage=terminal.usage;result=terminal.structured_output??terminal.result;
    calls=ev.filter(e=>e.type==='assistant').flatMap(e=>Array.isArray(e.message?.content)?e.message.content:[])
      .filter(c=>c?.type==='tool_use').map(c=>({tool:c.name,data:c.input}));
    models=[...ev.filter(e=>e.type==='system'&&e.subtype==='init').map(e=>e.model),
      ...ev.filter(e=>e.type==='assistant').map(e=>e.message?.model),
      ...Object.keys(terminal.modelUsage??{})];
    error=terminal.is_error===true||terminal.subtype!=='success';
  }else if(host==='jsonl'){
    const ends=ev.filter(e=>e.type==='result');
    if(ends.length!==1||ends[0].schema!==1)throw Error('Invalid JSONL terminal contract');
    terminal=ends[0];usage=terminal.usage;result=terminal.result;
    if(typeof terminal.ok!=='boolean')throw Error('Invalid JSONL status');
    if(!safeName(terminal.model))throw Error('Missing JSONL model identity');
    models=[terminal.model];error=!terminal.ok;
    const o=terminal.observations;
    if(o&&typeof o.routerInvoked==='boolean'&&Array.isArray(o.selectedSkills)&&o.selectedSkills.every(s=>typeof s==='string'))
      observation={routerObserved:o.routerInvoked,skills:[...new Set(o.selectedSkills.filter(s=>known.includes(s)))].sort(),observationAvailable:true};
    else observation={routerObserved:null,skills:[],observationAvailable:false};
  }else throw Error('Unsupported host');
  let normalized=emptyUsage(),usageIssue=null;
  try{
    if(usage==null)usageIssue='missing';
    else{
      normalized=normalizeUsage(host,usage);
      if(normalized.input==null||normalized.output==null)usageIssue='partial';
    }
  }catch{usageIssue='invalid';}
  if(!error&&typeof result!=='string'&&(result===null||typeof result!=='object'||Array.isArray(result)))
    throw Error('Missing final response');
  return {result,providerError:error,usage:normalized,usageIssue,...modelState(models,requested),
    ...(observation??observed(calls,known))};
}

export function priceEstimate(u,rates,modelMatch){
  if(!rates||modelMatch===false||u.input==null||u.output==null)return null;
  if(u.cached==null&&rates.cacheRead!==rates.input||u.cacheWrite==null&&rates.cacheWrite!==rates.input)return null;
  const read=u.cached??0,write=u.cacheWrite??0;
  if(read+write>u.input)return null;
  // Reasoning is already included in output, not a separate billed bucket.
  const price=((u.input-read-write)*rates.input+read*rates.cacheRead+
    write*rates.cacheWrite+u.output*rates.output)/1e6;
  return Number.isFinite(price)?price:null;
}

// No shell, bounded memory, no raw stderr retention. Kill the private child
// process group on POSIX; in Windows a spawned descendant may survive (run
// external clients in a disposable process/container when needed).
export async function runProcess(bin,args,{cwd,env,stdin='',timeoutMs=90000,maxBytes=8*1024*1024}={}){
  return new Promise(resolve=>{
    const start=performance.now(),group=process.platform!=='win32';
    let child;
    try{child=spawn(bin,args,{cwd,env,windowsHide:true,detached:group,stdio:['pipe','pipe','ignore'],shell:false});}
    catch{return resolve({status:'process-error',text:'',wallMs:performance.now()-start});}
    let captured=[],bytes=0,reason=null,done=false,force,fallback;
    function kill(signal){
      try{if(group&&child.pid)process.kill(-child.pid,signal);else child.kill(signal);}catch{/* child exited */}
    }
    function terminate(status){
      if(reason)return;reason=status;kill('SIGTERM');force=setTimeout(()=>kill('SIGKILL'),750);
      fallback=setTimeout(()=>{child.stdout.destroy();child.stdin.destroy();child.unref();finish('process-error');},1750);
    }
    const timer=setTimeout(()=>terminate('timeout'),timeoutMs);
    const finish=(status)=>{
      if(done)return;
      done=true;clearTimeout(timer);clearTimeout(force);clearTimeout(fallback);
      resolve({status:reason??status,text:Buffer.concat(captured).toString('utf8'),wallMs:performance.now()-start});
    };
    child.stdout.on('data',chunk=>{
      bytes+=chunk.length;
      if(bytes>maxBytes){terminate('output-limit');return;}
      if(!reason)captured.push(chunk);
    });
    child.on('error',()=>finish('process-error'));
    child.on('close',code=>finish(code===0?'ok':'process-error'));
    child.stdin.on('error',()=>{});
    child.stdin.end(stdin);
  });
}
