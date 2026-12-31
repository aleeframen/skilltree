import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync, readFileSync, existsSync, mkdirSync, writeFileSync, rmSync, realpathSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath,pathToFileURL} from 'node:url';

const entry = fileURLToPath(new URL('../skilltree.mjs',import.meta.url));
function setup(t) {
  const project = realpathSync.native(mkdtempSync(join(tmpdir(),'skilltree test ')));
  t.after(()=>rmSync(project,{recursive:true,force:true}));
  function call(...args) {
    return spawnSync(process.execPath,[entry,...args],{cwd:project,encoding:'utf8'});
  }
  function cli(...args) {
    const result=call(...args);
    assert.equal(result.status,0,result.stderr);
    return JSON.parse(result.stdout);
  }
  function skill(folder,name) {
    const dir = join(project,folder,name);
    mkdirSync(dir,{recursive:true});
    writeFileSync(join(dir,'SKILL.md'),'---\nname: '+name+'\ndescription: A local fixture\n---\n');
    return dir;
  }
  const initial=skill('library','brainstorming');
  assert.equal(cli('init','library').added,1);
  return {project,call,cli,skill,initial};
}
test('individual and bulk additions, automatic refresh, overrides and project detection',t=>{
  const {project,cli,skill}=setup(t);
  const one=skill('single','loki-mode');
  skill('bundle/other','python-testing');
  skill('bundle','react-ui');
  const change=cli('add',one,'bundle');
  assert.equal(change.added,3);
  assert.equal(change.unchanged,1);
  skill('library','roblox-luau');
  assert.equal(cli('search','--fresh','--json','roblox luau')[0].name,'roblox-luau');
  assert.equal(cli('groups','--cached').Roblox,1);
  const config=join(project,'.skilltree','config.json');
  const settings=JSON.parse(readFileSync(config,'utf8'));
  settings.overrides['loki-mode']=['My group'];
  writeFileSync(config,JSON.stringify(settings));
  assert.equal(cli('list','--group','My group')[0].name,'loki-mode');
  writeFileSync(join(project,'default.project.json'),'{}');
  assert.ok(cli('doctor').projectGroups.includes('Roblox'));
});
test('both adapter commands route from a project with spaces and restore leaves source unchanged',t=>{
  const {project,cli,initial}=setup(t);
  const source=join(initial,'SKILL.md');
  const before=readFileSync(source,'utf8');
  const plans=cli('install','both');
  assert.equal(plans.length,2);
  for (const {file} of plans) {
    assert.ok(file.startsWith(project));
    const text=readFileSync(file,'utf8');
    const path=text.match(/node "([^"]+)" route --json --compact -- QUERY/)[1];
    const trial=spawnSync(process.execPath,[path,'route','--json','--compact','--','brainstorming'],{cwd:project,encoding:'utf8'});
    assert.equal(trial.status,0,trial.stderr);
    assert.equal(JSON.parse(trial.stdout)[0].path,source);
  }
  assert.ok(cli('install','both').every(r=>!r.changed));
  cli('restore','both');
  assert.ok(plans.every(p=>!existsSync(p.file)));
  assert.equal(readFileSync(source,'utf8'),before);
});
test('preflight protects edited adapters from overwrite or deletion',t=>{
  const {call,cli}=setup(t);
  const [codex,claude]=cli('install','both');
  writeFileSync(claude.file,'custom');
  for (const action of ['install','restore']) {
    assert.notEqual(call(action,'both').status,0);
    assert.equal(readFileSync(claude.file,'utf8'),'custom');
    assert.ok(existsSync(codex.file));
  }
});
test('--version matches package.json and Node < 24 guard runs before node:sqlite',t=>{
  const pkg=JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8'));
  const ver=spawnSync(process.execPath,[entry,'--version'],{encoding:'utf8'});
  assert.equal(ver.status,0,ver.stderr);
  assert.equal(ver.stdout.trim(),pkg.version);
  const src=readFileSync(entry,'utf8');
  assert.equal(/^\s*import\b.*['"]node:sqlite['"]/m.test(src),false);
  const dir=mkdtempSync(join(tmpdir(),'skilltree-node-check-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const shim=join(dir,'old-node.mjs');
  writeFileSync(shim,"Object.defineProperty(process.versions,'node',{value:'22.14.0'});\nObject.defineProperty(process,'version',{value:'v22.14.0'});\n");
  const old=spawnSync(process.execPath,['--import',pathToFileURL(shim).href,entry,'--version'],{encoding:'utf8'});
  assert.equal(old.status,1);
  assert.match(old.stderr,/Node\.js 24\+.*v22\.14\.0/);
});
