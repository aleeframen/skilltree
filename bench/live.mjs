/**
 * Paid host pilot. Only pass reviewed skill metadata. Third-party bodies and supporting
 * files are deliberately omitted. Use a disposable OS account with no managed
 * extensions. The host sees skill contents and may send them to its provider.
 * Never point work at a repository. Use a new private directory per run.
 *
 * Six fictional internal standards below are supplied as additional skills.
 * Four controls have answers independent of those standards. A pass requires
 * an exact trimmed response (case-sensitive). Invoked means observed router
 * tool activity, not proof of use of a particular specialist. No transcripts
 * or API keys are written by this runner. Host state may remain in work.
 */
import {spawnSync,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {existsSync, lstatSync, readdirSync, realpathSync, mkdirSync, writeFileSync, appendFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname, join, isAbsolute, resolve} from 'node:path';
import {homedir} from 'node:os';
import {DatabaseSync} from 'node:sqlite';
import {scan, list} from '../lib/catalog.mjs';
import {template} from '../lib/adapters.mjs';
const cli=fileURLToPath(new URL('../skilltree.mjs',import.meta.url));

// id, prompt, exact answer, optional fictional standard.
const tasks = [
  ['queue','Which retry interval in milliseconds does the Marigold queue policy require?', '7319','Marigold queue retry interval in milliseconds'],
  ['avatar','What is the Roblox animation prefix in the Juniper avatar convention?', 'JNP_68','Juniper avatar convention for Roblox animation prefix'],
  ['backup','How many days of backups must we retain under the Tarragon database policy?', '83','Tarragon database backup retention in days'],
  ['region','Which region code is specified in the Larkspur deployment standard?', 'NX-49','Larkspur cloud deployment region code'],
  ['schema','What is the primary key column in the Copperleaf schema guide?', 'cpl_key17','Copperleaf SQL schema primary key column'],
  ['layout','How wide in pixels should the sidebar be under the Suncrest layout rules?', '277','Suncrest layout rules for sidebar width in pixels'],
  ['slice','What string does Python "planet"[1:4] produce without the surrounding quotes?', 'lan'],
  ['join','How many rows result from a cross join of tables with 3 and 7 rows?', '21'],
  ['sort','Sort 8,3,1,4 numerically ascending, separated by commas without spaces.', '1,3,4,8'],
  ['math','Compute 19 times 6.', '114']
];
const arms = ['baseline','native','both','routed'];
function schedule(repeats, seed) {
  const shuffle = arr => {
    const a = [...arr];
    for (let i=a.length-1;i>0;i--) {
      seed = (Math.imul(seed,1664525)+1013904223)>>>0;
      const j = seed%(i+1);
      [a[i],a[j]]=[a[j],a[i]];
    }
    return a;
  };
  const plan=[];
  for(let repeat=1;repeat<=repeats;repeat++) for(const [task] of shuffle(tasks))
    for(const condition of shuffle(arms)) plan.push({condition,task,repeat});
  return plan;
}

export function parseTrial(host, text, answer) {
  const events=text.trim().split(/\r?\n/).map(line=>JSON.parse(line));
  const claude=host==='claude';
  const ends=events.filter(e=>e.type===(claude?'result':'turn.completed'));
  if(ends.length!==1||events.some(e=>e.is_error||['turn.failed','error'].includes(e.type)))
    throw Error('Incomplete or failed host trial');
  const u=ends[0].usage;
  const input=u?.input_tokens, output=u?.output_tokens;
  const cached=(claude?u?.cache_read_input_tokens:u?.cached_input_tokens)??null;
  const creation=claude?u?.cache_creation_input_tokens??0:0;
  const reasoning=u?.reasoning_output_tokens??null;
  if(![input,output,creation,cached??0,reasoning??0].every(n=>Number.isSafeInteger(n)&&n>=0))
    throw Error('Missing or invalid usage');
  const items=events.filter(e=>e.type==='item.completed').map(e=>e.item);
  const calls=claude?events.filter(e=>e.type==='assistant').flatMap(e=>e.message.content.filter(c=>c.type==='tool_use'))
    :items.filter(i=>['command_execution','mcp_tool_call','web_search','file_change','collab_tool_call','tool_call'].includes(i.type));
  const result=claude?ends[0].result:items.findLast(i=>i.type==='agent_message')?.text;
  if(typeof result!=='string') throw Error('Missing final answer');
  const invoked=calls.some(i=>/skilltree-router|skilltree\.mjs.*\bsearch\b/i.test(JSON.stringify(i.input??i.command??i.arguments??'')));
  return {input:input+creation+(claude?cached??0:0),output,cached,reasoning,tools:calls.length,invoked,success:result.trim()===answer};
}

function folder(p) {
  mkdirSync(p,{recursive:true,mode:0o700});
  return p;
}
function writeSkill(root,name,body) {
  writeFileSync(join(folder(join(root,name)),'SKILL.md'),body,{flag:'wx',mode:0o600});
}
function prepare(work,host,files) {
  const store=folder(join(work,'library'));
  for(const [name,body] of files) writeSkill(store,name,body);
  const states={};
  for(const condition of arms) {
    const home=folder(join(work,condition));
    const cwd=folder(join(home,'project'));
    const extra=folder(join(home,'extras'));
    const skills=folder(host==='claude'?join(extra,'.claude','skills'):join(cwd,'.agents','skills'));
    if(['native','both'].includes(condition)) for(const [name,body] of files) writeSkill(skills,name,body);
    if(['both','routed'].includes(condition)) {
      const state=folder(join(cwd,'.skilltree'));
      const config={roots:[store]};
      writeFileSync(join(state,'config.json'),JSON.stringify(config),{flag:'wx'});
      const db=new DatabaseSync(join(state,'index.sqlite'));
      try {
        scan(db,[store],config);
        const names=new Set(list(db).map(row=>row.name));
        if(names.size!==files.size||[...files.keys()].some(k=>!names.has(k))) throw Error('Catalog failed isolation check');
      } finally { db.close(); }
      writeSkill(skills,'skilltree-router',template(host).replace('search --json','search --cached --json'));
    }
    states[condition]={home,cwd,store,extra};
  }
  return states;
}

function checkWork(work,host) {
  if(!isAbsolute(work)||!lstatSync(work).isDirectory()||realpathSync(work)!==resolve(work)||readdirSync(work).length)
    throw Error('Expected an empty absolute private directory without links');
  if(process.platform!=='win32'&&(lstatSync(work).mode&0o077)) throw Error('Use mode 0700 for private work');
  for(let dir=work;;dir=dirname(dir)) {
    const local=dir===homedir()?[]:['.agents','.claude','.codex'];
    if([...local,'.git','AGENTS.md','CLAUDE.md','.mcp.json'].some(n=>existsSync(join(dir,n))))
      throw Error('Inherited host configuration or repository detected. Use a clean temporary directory.');
    if(dirname(dir)===dir) break;
  }
  if(['/etc/codex','/etc/claude-code','/Library/Application Support/ClaudeCode'].some(existsSync))
    throw Error('Managed host configuration detected; use an isolated machine.');
}

function mask(dir) {
  if(!existsSync(dir)) return '';
  if(lstatSync(dir).isSymbolicLink()) throw Error('Cannot isolate linked skills');
  let rules='';
  for(const entry of readdirSync(dir,{withFileTypes:true})) {
    const p=join(dir,entry.name);
    if(entry.isSymbolicLink()) throw Error('Cannot isolate linked skills');
    if(entry.isDirectory()) rules+=mask(p);
    else if(entry.name.toLowerCase()==='skill.md')
      rules+='[[skills.config]]\npath = '+JSON.stringify(realpathSync.native(p))+'\nenabled = false\n';
  }
  return rules;
}

function execute(bin,args,cwd,env) {
  const child=spawnSync(bin,args,{cwd,env,windowsHide:true,encoding:'utf8',timeout:180000,maxBuffer:16*1024*1024});
  if(child.status!==0||child.error) throw Error('Host failed or timed out during '+args[0]+'; stopping immediately. Check host version, permissions and API credentials.');
  return child.stdout;
}

export async function runLive(rows,{host,bin,model,repeats=1,seed=42,size=rows.length,live=false,preflight=false,work}={}) {
  if(!['codex','claude'].includes(host)||!Number.isSafeInteger(seed)||!Number.isInteger(size)||size<0||size>rows.length||
      !Number.isInteger(repeats)||repeats<1||repeats>20) throw Error('Invalid host, seed, size or repeats');
  const files=new Map();
  for(const [name,,answer,label] of tasks) if(label) {
    const id='pilot-'+name;
    files.set(id,'---\nname: '+id+'\ndescription: '+label+'\n---\n'+label+' is '+answer+'.\n');
  }
  const used=new Set(files.keys());
  for(const {name,description} of rows.slice(0,size)) {
    if(!/^[a-z0-9][a-z0-9_-]{0,127}$/i.test(name)||/^(con|prn|aux|nul|com\d|lpt\d|skilltree-router)$/i.test(name)||
        !description?.trim()||used.has(name.toLowerCase())) throw Error('Invalid or duplicate metadata. Choose distinct safe skill names.');
    used.add(name.toLowerCase());
    files.set(name,'---\nname: '+JSON.stringify(name)+'\ndescription: '+JSON.stringify(description)+'\n---\nMetadata-only comparison entry.\n');
  }
  const plan=schedule(repeats,seed);
  const summary={host,model,size,fixtureSkills:6,repeats,seed,calls:plan.length};
  if(live!==true && !preflight) return {...summary,live:false,plan,trials:[]};
  if(preflight && live)throw Error('Preflight and live are mutually exclusive');
  if(!bin||!isAbsolute(bin)||!lstatSync(realpathSync(bin)).isFile()||!work||(live&&(!model||!/^[\w][\w.:/-]*$/.test(model))))
    throw Error('Provide an absolute host executable, work directory and model');
  checkWork(work,host);
  const codex=host==='codex';
  const key=codex?'CODEX_API_KEY':'ANTHROPIC_API_KEY';
  if(live&&!process.env[key]?.trim()) throw Error('Set '+key+' only for an explicitly authorized paid run');
  const rules=codex?mask(join(homedir(),'.agents','skills')):'';
  const states=prepare(work,host,files);
  const visibility={};
  await Promise.all(Object.entries(states).map(async ([condition,state])=>{
    const {home,cwd}=state;
    const profile=folder(join(home,'profile'));
    const tmp=folder(join(home,'tmp'));
    const env=state.env={HOME:home,USERPROFILE:home,CODEX_HOME:profile,CLAUDE_CONFIG_DIR:profile,
      APPDATA:profile,LOCALAPPDATA:profile,TEMP:tmp,TMP:tmp,TMPDIR:tmp,PATH:process.env.PATH,
      DISABLE_AUTOUPDATER:'1',CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC:'1'};
    for(const name of ['SystemRoot','ComSpec','PATHEXT','WINDIR','LANG']) if(process.env[name]) env[name]=process.env[name];
    if(codex) writeFileSync(join(profile,'config.toml'),rules,{flag:'wx'});
    const version=execute(bin,['--version'],cwd,env).trim();
    if(!new RegExp(host,'i').test(version)) throw Error('Executable does not match host');
    summary.version=version;
    if(codex) {
      const {stdout}=await promisify(execFile)(bin,['debug','prompt-input','Inspect available skills'],{cwd,env,windowsHide:true,timeout:420000,maxBuffer:8388608});
      const rendered=JSON.parse(stdout);
      const section=rendered.flatMap(x=>x.content??[]).map(x=>x.text??'').filter(x=>x.includes('<skills_instructions>')).join('\n');
      if(!section||section.includes('skilltree-router')!==['both','routed'].includes(condition)||
        section.includes('pilot-avatar')!==['native','both'].includes(condition)||
        section.replaceAll('\\','/').includes(join(homedir(),'.agents','skills').replaceAll('\\','/'))) throw Error('Codex visibility mismatch: '+condition);
      visibility[condition]={bytes:Buffer.byteLength(section),router:section.includes('skilltree-router'),visibleFixtures:tasks.filter(([id,,,label])=>label&&section.includes('pilot-'+id)).length};
    }
  }));
  if(preflight) {
    const local=tasks.map(([id,question,,label])=>{
      const hits=JSON.parse(execute(process.execPath,[cli,'search','--cached','--compact','--',question],
        states.routed.cwd,states.routed.env));
      return {id,expected:label?'pilot-'+id:null,matches:hits.map(r=>r.name)};
    });
    return {...summary,visibility,preflight:true,live:false,trials:[],local};
  }
  const trials=[];
  for(const trial of plan) {
    const {cwd,env,store,extra}=states[trial.condition];
    const [,question,answer]=tasks.find(t=>t[0]===trial.task);
    const prompt=question+' Use relevant available skills if needed. Do not modify anything or contact external services. Return only the answer, no punctuation or explanation. If unknown, return UNKNOWN.';
    const args=codex?['exec','--json','--ephemeral','--skip-git-repo-check','--sandbox','read-only','--model',model,prompt]:
      ['-p','--bare','--no-session-persistence','--output-format','stream-json','--verbose','--model',model,
       '--permission-mode','dontAsk','--tools','Skill,Read,Bash','--allowedTools','Skill','Read','Bash(node "'+cli+'" search --cached --json --compact -- *)',
       '--add-dir',extra,...(['both','routed'].includes(trial.condition)?['--add-dir',store]:[]),'--',prompt];
    const t=performance.now();
    const text=execute(bin,args,cwd,{...env,[key]:process.env[key]});
    const ms=Math.round(performance.now()-t);
    const row={...trial,ms,...parseTrial(host,text,answer)};
    trials.push(row);
    appendFileSync(join(work,'trials.jsonl'),JSON.stringify(row)+'\n',{mode:0o600});
  }
  return {...summary,live:true,trials};
}
