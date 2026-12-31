#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync, realpathSync, lstatSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { homedir } from 'node:os';
if (Number(process.versions.node.split('.')[0]) < 24) {
  console.error(`SkillTree requires Node.js 24+ (found ${process.version}) for built-in node:sqlite.`);
  process.exit(1);
}
import { scan, list, fastScan, eligible } from './lib/catalog.mjs';
import { buildRouter } from './lib/rank.mjs';
import { projectGroups } from './lib/project.mjs';
import { adapters } from './lib/adapters.mjs';
import { discover,wizard,runtime,runtimeEntry } from './lib/setup.mjs';
import { compact,provenance,duplicates,shortlist,compatibility,budgeted } from './lib/selection.mjs';
import { localScope,routingStatus,changeRouting,stateFile } from './lib/control.mjs';

async function loadBench(name) {
  const path = `./bench/${name}.mjs`;
  try { return await import(path); }
  catch (error) {
    if (error.code === 'ERR_MODULE_NOT_FOUND' && !existsSync(new URL(path, import.meta.url)))
      throw Error('Benchmark commands require a full SkillTree checkout (bench/ is not included in the runtime package).');
    throw error;
  }
}

const help = `SkillTree - Node 24+
node skilltree.mjs [--project DIR | --global] COMMAND [options]
  init [DIR ...]            index trusted skill roots or discover user roots
  setup [DIR ...]           guided setup or --yes --client codex|claude|both|t3code|agents|opencode|gemini|none
  discover                  preview available user and project skill roots
  add DIR ...               register single skill folders or bulk sources
  scan | organize           refresh all configured roots
  scan DIR                  refresh one registered root
  check NAME ...            inspect declared conflicts and dependencies
  groups | review | duplicates
  list [--group GROUP] [--root DIR]  list skill metadata
  search | explain QUERY    rank by task, with evidence
  route [--manual] QUERY    bounded default-enabled agent routing; honors state
  pause | stop | resume | inherit | status   project/global routing controls
  install CLIENT [--skill-only]  install skill and default routing guidance
  restore CLIENT            remove unchanged skill and managed guidance block
  doctor | benchmark | tokens [native.json only.json both.json]
  evaluate --scaling --bin PATH [--vocab FILE] | evaluate --pilot --host codex|claude
  report FILE --html [--out DIR]
  profile DIR               generate a new isolated Codex home
  usage FILE.jsonl | compare codex|claude NATIVE_LOG ROUTED_LOG
Options: --json --compact --cached --fresh --strict --limit 3
Search: --budget N [--vocab FILE] --keep-duplicates
Modes: --mode adaptive|keyword|semantic|hybrid|vector
Use -- before free text to avoid parsing it as options.`;

function save(file, config) {
  const tmp = file + '.' + process.pid + '.tmp';
  writeFileSync(tmp, JSON.stringify(config,null,2) + '\n', {flag:'wx'});
  renameSync(tmp,file);
}

async function run() {
  const {values: flags,positionals:[cmd,...args]} = parseArgs({
    allowPositionals:true, options:{
      ...Object.fromEntries(['live','scaling','pilot','html','preflight'].map(k=>[k,{type:'boolean'}])),
      ...Object.fromEntries(['bin','host','work','model','repeats','size','seed','out','renders','vocab'].map(k=>[k,{type:'string'}])),
      project:{type:'string'},group:{type:'string'},mode:{type:'string'},limit:{type:'string'},
      budget:{type:'string'},root:{type:'string'},'keep-duplicates':{type:'boolean'},
      manual:{type:'boolean'},'skill-only':{type:'boolean'},yes:{type:'boolean'},client:{type:'string'},version:{type:'boolean'},
      global:{type:'boolean'},fresh:{type:'boolean'},compact:{type:'boolean'},
      json:{type:'boolean'},cached:{type:'boolean'},strict:{type:'boolean'},help:{type:'boolean',short:'h'}
    }
  });
  if(flags.version){
    const {version}=JSON.parse(readFileSync(new URL('./package.json',import.meta.url),'utf8'));
    return console.log(version);
  }
  if (!cmd || cmd === 'help' || flags.help) return console.log(help);
  if(cmd==='report') return (await loadBench('evaluate')).report(args[0],flags);
  if (cmd==='usage') return (await loadBench('tokens')).compareUsage(readFileSync(args[0],'utf8'));
  if (cmd==='compare') return (await loadBench('tokens')).compareLogs(args[0],...args.slice(1).map(p=>readFileSync(p,'utf8')));
  if ((flags.global && flags.project) || (flags.cached && flags.fresh)) throw Error('Conflicting options.');
  const home=realpathSync(homedir());
  let project=realpathSync(flags.global ? home : flags.project || '.');
  const controls=['pause','stop','resume','inherit','status'];
  let routeContext;
  if(controls.includes(cmd)||cmd==='route'){
    const cwd=realpathSync(flags.project||'.');
    const local=flags.project?cwd:localScope(cwd,home);
    if(controls.includes(cmd)){
      if(args.length)throw Error('Routing controls take no positional arguments.');
      if(cmd==='status')return routingStatus(local,{home,global:flags.global});
      return changeRouting(local,cmd,{home,global:flags.global});
    }
    if(!args.join(' ').trim())throw Error('Specify a short task query.');
    const policy=routingStatus(local,{home,manual:flags.manual});
    if(!policy.allowed)return [];
    project=flags.global?(existsSync(stateFile(home,'config.json'))?home:null):policy.index;
    if(!project)return [];
    routeContext=local;
    // A route is always compact JSON, bounded by default. Existing search and
    // explain remain explicit diagnostic commands and retain their behavior.
    flags.compact=true;
    flags.json=true;
  }
  if(cmd==='discover')return discover(project);
  const state = join(project,'.skilltree');
  const configFile = join(state,'config.json');
  const file = join(state,'index.sqlite');
  if (cmd === 'restore') return adapters(project,args[0],{restore:true,global:flags.global});
  for (const p of [state,configFile,file]) {
    if (lstatSync(p,{throwIfNoEntry:false})?.isSymbolicLink()) throw Error('Unexpected symlink: '+p);
  }
  let config,setup;
  if(cmd==='setup'){
    setup=await wizard(project,args,flags,existsSync(configFile));
    if(!setup)return {cancelled:true};
    if(setup.client!=='none')adapters(project,setup.client,{global:flags.global,entry:runtimeEntry(state),preview:true,skillOnly:flags['skill-only']});
  }
  if (cmd === 'init'||(setup&&!existsSync(configFile))) {
    if (existsSync(configFile)) throw Error('Already initialized. Use add or scan.');
    const defaults = ['.agents','.claude'].flatMap(d => [homedir(),project].map(base=>join(base,d,'skills'))).filter(existsSync);
    const roots = setup?setup.roots:args.length ? args : defaults;
    if (!roots.length) throw Error('Specify at least one skill folder.');
    config = {roots:[...new Set(roots.map(p=>realpathSync(p)))], categories:{}, overrides:{}, aliases:{}};
    mkdirSync(state,{recursive:true});
    const ignore=stateFile(project,'.gitignore');
    if(!existsSync(ignore))writeFileSync(ignore,'*\n',{flag:'wx'});
  } else {
    if (!existsSync(configFile)) throw Error('Run init first in this project.');
    config = JSON.parse(readFileSync(configFile,'utf8'));
    if (!Array.isArray(config.roots) || !config.roots.length) throw Error('Set config.roots to a non-empty array.');
    if(setup)config.roots=[...new Set([...config.roots,...setup.roots])];
    if (cmd === 'add') {
      if (!args.length) throw Error('Provide one or more skill directories.');
      config.roots = [...new Set([...config.roots,...args.map(p=>realpathSync(p))])];
    }
  }
  if (cmd === 'install') {
    const entry=runtimeEntry(state);
    adapters(project,args[0],{global:flags.global,entry,preview:true,skillOnly:flags['skill-only']});
    runtime(state);
    return adapters(project,args[0],{global:flags.global,entry,skillOnly:flags['skill-only']});
  }
  const roots = config.roots.map(p=>resolve(project,p));
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(file);
  try {
    db.exec('PRAGMA busy_timeout=5000');
    const refresh = () => scan(db,roots,config);
    if(setup){
      const result=refresh();
      if(setup.client!=='none')runtime(state);
      save(configFile,config);
      const installed=setup.client==='none'?[]:adapters(project,setup.client,{global:flags.global,entry:runtimeEntry(state),skillOnly:flags['skill-only']});
      return {indexed:result.total,warnings:result.warnings,adapters:installed};
    }
    if (['init','add','scan','organize'].includes(cmd)) {
      if(cmd==='scan' && args.length>1)throw Error('Specify one configured root or omit it for a full scan');
      const summary = cmd==='scan' && args.length ? scan(db,roots,config,resolve(args[0])) : refresh();
      if (cmd === 'init' || cmd === 'add') save(configFile,config);
      return summary;
    }
    if (!flags.cached) {
      const report = !flags.fresh && ['search','explain','route'].includes(cmd)
        ? fastScan(db,roots,config,config.cacheMs ?? 30000) : refresh();
      if (report.warnings?.length) console.error(report.warnings.length+' scan warnings. Run scan for details.');
    }
    const all = provenance(list(db),roots,config.sources);
    const root=flags.root && realpathSync(flags.root);
    if(root && !roots.includes(root))throw Error('Unknown skill root');
    const rows = all.filter(r=>(!flags.group||r.groups.includes(flags.group))&&(!root||r.root===root));
    const context = projectGroups(routeContext || (flags.global ? process.cwd() : project));
    switch(cmd) {
      case 'evaluate': return (await loadBench('evaluate')).evaluate(rows,flags);
      case 'profile': {
        if (args.length!==1 || !all.length || flags.group || root) throw Error('Specify a new directory and a full index.');
        const dir=resolve(args[0]);
        mkdirSync(dir,{recursive:false});
        const rules=all.map(r=>'[[skills.config]]\npath = '+JSON.stringify(r.path)+'\nenabled = false\n');
        writeFileSync(join(dir,'.gitignore'),'*\n',{flag:'wx'});
        writeFileSync(join(dir,'config.toml'),rules.join('\n'),{flag:'wx'});
        return {codexHome:dir,disabledForNativeDiscovery:rules.length};
      }
      case 'doctor': return {node:process.version,roots,indexed:all.length,projectGroups:context,
        integrity:db.prepare('PRAGMA quick_check').get(), routing:routingStatus(project,{home,global:flags.global}), adapters:['.agents','.claude'].filter(d=>existsSync(join(project,d,'skills','skilltree-router','SKILL.md')))};
      case 'groups': return Object.fromEntries(Object.entries(Object.groupBy(rows.flatMap(r=>r.groups),g=>g))
        .map(([k,v])=>[k,v.length]).sort((a,b)=>b[1]-a[1]));
      case 'list': return rows;
      case 'review': return rows.filter(r=>r.groups.includes('Uncategorized') || !r.description);
      case 'duplicates': return duplicates(rows);
      case 'check': return compatibility(rows.filter(r=>args.includes(r.name)&&eligible(r.path)),args);
      case 'benchmark': return (await loadBench('run')).benchmark(rows);
      case 'tokens': return (await loadBench('tokens')).tokenStudy(rows,config,flags.global,args);
      case 'route':
      case 'search':
      case 'explain': {
        const mode=flags.mode || config.mode || 'adaptive', limit=Number(flags.limit ?? 3);
        if (!args.join(' ').trim() || !['adaptive','vector','keyword','semantic','hybrid'].includes(mode) ||
            !Number.isInteger(limit) || limit<1 || limit>100) throw Error(help);
        if(mode==='vector' && (flags.strict || config.strict)) throw Error('Strict filtering requires a lexical mode.');
        const route=mode==='vector' ? (await import('./lib/vectors.mjs')).buildVectorRouter(rows,config) : buildRouter(rows,config);
        const ranked=route(args.join(' '),{mode,limit:rows.length,projectGroups:context,strict:flags.strict});
        const matches=shortlist(ranked,limit,eligible,flags['keep-duplicates']);
        const budget=flags.budget??(cmd==='route'?(config.budget??2048):cmd==='search'?config.budget:undefined);
        if(budget!==undefined){
          const vocab=flags.vocab??config.vocab;
          const count=vocab?(await import('./lib/o200k.mjs')).tokenizer(flags.vocab?resolve(vocab):resolve(project,vocab)).count:undefined;
          console.log(budgeted(matches,Number(budget),count,flags.compact));
          return;
        }
        if (flags.compact) { console.log(compact(matches)); return; }
        if (flags.json || cmd==='explain') return matches;
        console.log(matches.map(r=>r.name+'  ['+r.groups.join(', ')+']\n  '+r.path).join('\n') || 'No confident match.');
        return;
      }
      default: throw Error(help);
    }
  } finally { db.close(); }
}

try {
  const result = await run();
  if (result !== undefined) console.log(JSON.stringify(result,null,2));
} catch (error) {
  console.error('SkillTree:',error.message);
  process.exitCode=1;
}
