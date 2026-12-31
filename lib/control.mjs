import { existsSync, lstatSync, mkdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { homedir } from 'node:os';
import { randomUUID } from 'node:crypto';

const actions = {pause:'paused',stop:'stopped',resume:'enabled',inherit:'inherit'};
const modes = ['enabled','paused','stopped','inherit'];

function regular(path,directory=false) {
  const stat=lstatSync(path,{throwIfNoEntry:false});
  if(stat && !(directory?stat.isDirectory():stat.isFile()))throw Error('Unsafe SkillTree path: '+path);
  return Boolean(stat);
}

export function stateFile(base,name){
  const state=join(base,'.skilltree');
  regular(state,true);
  const file=join(state,name);
  regular(file);
  return file;
}

// Use the nearest explicitly initialized/control scope, but never cross a Git
// root (including a worktree .git file) or fall back to an unrelated parent.
export function localScope(cwd,home=homedir()){
  for(let dir=cwd;;dir=dirname(dir)){
    if(dir!==home&&(existsSync(stateFile(dir,'config.json'))||existsSync(stateFile(dir,'routing.json'))))return dir;
    if(existsSync(join(dir,'.git')))return dir;
    if(dir===home||dirname(dir)===dir)break;
  }
  return cwd;
}
function mode(base){
  const file=stateFile(base,'routing.json');
  if(!existsSync(file))return 'inherit';
  const state=JSON.parse(readFileSync(file,'utf8'));
  if(state.version!==1||!modes.includes(state.mode))throw Error('Invalid routing state: '+file);
  return state.mode;
}
export function routingStatus(local,{home=homedir(),global=false,manual=false}={}){
  const globalMode=mode(home);
  const localMode=global||local===home?'inherit':mode(local);
  const effective=[globalMode,localMode].includes('stopped')?'stopped':
    [globalMode,localMode].includes('paused')?'paused':'enabled';
  const base=existsSync(stateFile(local,'config.json'))&&!global?local:
    existsSync(stateFile(home,'config.json'))?home:null;
  return {scope:global?'global':'project',project:local,globalMode,localMode,mode:effective,
    automatic:effective==='enabled',allowed:effective==='enabled'||(effective==='paused'&&manual),
    index:base,indexScope:base===home?'global':base?'project':null};
}
export function changeRouting(local,action,{home=homedir(),global=false}={}){
  if(!Object.hasOwn(actions,action))throw Error('Expected pause, stop, resume or inherit');
  if(!global&&local===home)throw Error('Specify --global to change user-wide routing state.');
  const base=global?home:local, file=stateFile(base,'routing.json');
  mkdirSync(dirname(file),{recursive:true});
  const ignore=stateFile(base,'.gitignore');
  if(!existsSync(ignore))writeFileSync(ignore,'*\n',{flag:'wx'});
  const tmp=join(dirname(file),'routing-'+randomUUID()+'.tmp');
  writeFileSync(tmp,JSON.stringify({version:1,mode:actions[action]},null,2)+'\n',{flag:'wx',mode:0o600});
  renameSync(tmp,file);
  return routingStatus(local,{home,global});
}
