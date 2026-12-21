import {createInterface} from 'node:readline';
import {existsSync,lstatSync,readdirSync,realpathSync,readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {resolve,join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';

export function discover(project,home=homedir()){
  const roots=new Set();
  for(const base of [project,home])for(const folder of ['.agents','.claude','.codex']){
    const parent=join(base,folder), path=join(parent,'skills');
    if(!lstatSync(parent,{throwIfNoEntry:false})?.isDirectory() ||
       !lstatSync(path,{throwIfNoEntry:false})?.isDirectory())continue;
    if(readdirSync(path,{withFileTypes:true}).some(f=>f.isDirectory()&&!f.name.startsWith('.')&&f.name!=='skilltree-router'||f.isFile()&&f.name==='SKILL.md'))
      roots.add(realpathSync.native(path));
  }
  return [...roots];
}

export async function wizard(project,args,flags,existing){
  const choices=['codex','claude','both','none'];
  if(flags.client&&!choices.includes(flags.client))throw Error('Expected --client codex, claude, both or none');
  const paths=args.length?args:existing?[]:discover(project);
  const rl=flags.yes?null:createInterface({input:process.stdin,output:process.stderr});
  const lines=rl?.[Symbol.asyncIterator]();
  async function ask(question){
    process.stderr.write(question+' ');
    const answer=await lines.next();
    if(answer.done)throw Error('Setup cancelled before saving');
    return answer.value.trim();
  }
  try{
    let selected=paths;
    if(!args.length&&!existing&&rl){
      paths.forEach((p,i)=>console.error('  '+(i+1)+'. '+p));
      const input=await ask(paths.length?'Choose trusted folders (1,2 or all), or enter a directory:':'Enter a trusted skill directory:');
      if(!input)return;
      if(input!=='all')selected=/^\d+(?:\s*,\s*\d+)*$/.test(input)&&paths.length?
        input.split(',').map(n=>paths[Number(n)-1]):[input.replace(/^"|"$/g,'')];
    }
    if(!existing&&!selected.length)throw Error('No library detected. Run setup with a trusted skill folder.');
    const roots=[...new Set(selected.map(p=>{
      if(!p)throw Error('Invalid folder selection');
      const root=realpathSync.native(resolve(p));
      if(!lstatSync(root).isDirectory())throw Error('Expected a directory');
      return root;
    }))];
    const client=flags.client??(rl?(await ask('Install adapters (codex / claude / both / none) [none]')).toLowerCase()||'none':'none');
    if(!choices.includes(client))throw Error('Invalid adapter choice');
    console.error(['SkillTree setup',project,existing?'Keep existing library settings':'New local index',...roots,'Adapters: '+client].join('\n  '));
    if(rl&&!/^y(es)?$/i.test(await ask('Save this setup? [y/N]')))return;
    return {roots,client};
  }finally{rl?.close();}
}

// Keep generated adapters independent of the temporary npm execution cache.
export function runtime(state){
  const base=dirname(dirname(fileURLToPath(import.meta.url)));
  const target=join(state,'runtime-0.6.1');
  const plan=[];
  for(const dir of ['','lib','bench']){
    const dst=join(target,dir);
    const info=lstatSync(dst,{throwIfNoEntry:false});
    if(info&&!info.isDirectory())throw Error('Unsafe runtime directory '+dst);
    const files=dir?readdirSync(join(base,dir)).filter(n=>n.endsWith('.mjs')&&!n.endsWith('.test.mjs')):['skilltree.mjs','package.json'];
    for(const name of files){
      const path=join(dst,name),body=readFileSync(join(base,dir,name));
      const prior=lstatSync(path,{throwIfNoEntry:false});
      if(prior&&(!prior.isFile()||!body.equals(readFileSync(path))))throw Error('Preserving modified runtime file '+path);
      if(!prior)plan.push({path,body});
    }
  }
  for(const {path,body} of plan){
    mkdirSync(dirname(path),{recursive:true});
    writeFileSync(path,body,{flag:'wx'});
  }
  return join(target,'skilltree.mjs');
}
