import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,existsSync,mkdirSync,writeFileSync,rmSync,realpathSync,symlinkSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {template} from '../lib/adapters.mjs';

const entry=fileURLToPath(new URL('../skilltree.mjs',import.meta.url));
function fixture(t){
  const home=realpathSync.native(mkdtempSync(join(tmpdir(),'portable tree ')));
  t.after(()=>rmSync(home,{recursive:true,force:true}));
  const project=join(home,'app'),other=join(home,'other'),nested=join(project,'src');
  mkdirSync(nested,{recursive:true});mkdirSync(other);
  mkdirSync(join(project,'.git'));mkdirSync(join(other,'.git'));
  const root=join(home,'trusted','migration-review');
  mkdirSync(root,{recursive:true});
  writeFileSync(join(root,'SKILL.md'),'---\nname: migration-review\ndescription: Review SQL migration changes.\n---\nCheck database compatibility.');
  const env={...process.env,HOME:home,USERPROFILE:home};
  const run=(args,cwd=project,bin=entry)=>spawnSync(process.execPath,[bin,...args],{cwd,env,encoding:'utf8'});
  const json=(args,cwd=project,bin=entry)=>{
    const r=run(args,cwd,bin);
    assert.equal(r.status,0,r.stderr);
    return JSON.parse(r.stdout);
  };
  return {home,project,other,nested,root,run,json};
}
test('T3 Code provider adapters, automatic guidance, real routes and restore preserve existing instructions',t=>{
  const {project,root,nested,json}=fixture(t);
  const original='Existing instructions, untouched.\r\nAnother line.';
  for(const name of ['AGENTS.md','CLAUDE.md'])writeFileSync(join(project,name),original);
  const setup=json(['setup',root,'--yes','--client','t3code']);
  assert.equal(setup.indexed,1);
  assert.equal(setup.adapters.length,2);
  const contents=['.agents','.claude'].map(name=>readFileSync(join(project,name,'skills','skilltree-router','SKILL.md'),'utf8'));
  assert.equal(contents[0],contents[1]);
  assert.match(contents[0],/route --json --compact -- QUERY/);
  const runtime=contents[0].match(/node "([^"]+)"/)[1];
  assert.match(runtime,/runtime-[a-f0-9]{16}[/\\]skilltree\.mjs$/);
  assert.equal(json(['route','migration-review'],nested,runtime)[0].name,'migration-review');
  for(const name of ['AGENTS.md','CLAUDE.md']){
    const body=readFileSync(join(project,name),'utf8');
    assert.ok(body.startsWith(original));
    assert.equal(body.split('<!-- skilltree:begin -->').length,2);
    assert.match(body,/skip trivial/i);
  }
  assert.ok(json(['setup','--yes','--client','t3code']).adapters.every(r=>!r.changed));
  // User edits outside the managed block survive restoration exactly.
  const agents=join(project,'AGENTS.md');
  writeFileSync(agents,readFileSync(agents,'utf8')+'\nUser added this.\n');
  json(['restore','t3code']);
  assert.equal(readFileSync(agents,'utf8'),original+'\nUser added this.\n');
  assert.equal(readFileSync(join(project,'CLAUDE.md'),'utf8'),original);
  for(const folder of ['.agents','.claude'])assert.ok(!existsSync(join(project,folder,'skills','skilltree-router','SKILL.md')));
});
test('persistent project and global controls, nested routing, manual pause override and stop precedence',t=>{
  const {home,project,other,nested,root,json,run}=fixture(t);
  assert.equal(json(['status']).mode,'enabled');
  assert.deepEqual(json(['route','migration-review']),[]);
  assert.ok(!existsSync(join(project,'.skilltree'))&&!existsSync(join(home,'.skilltree')));
  json(['--global','setup',root,'--yes','--client','both']);
  assert.ok(existsSync(join(home,'.codex','AGENTS.md')));
  assert.ok(existsSync(join(home,'.claude','CLAUDE.md')));
  assert.equal(json(['route','migration-review'],nested)[0].name,'migration-review');
  assert.equal(json(['pause'],nested).mode,'paused');
  assert.ok(existsSync(join(project,'.skilltree','routing.json')));
  assert.deepEqual(json(['route','migration-review'],nested),[]);
  assert.equal(json(['route','--manual','migration-review'],nested)[0].name,'migration-review');
  assert.equal(json(['route','migration-review'],other)[0].name,'migration-review');
  assert.equal(json(['stop'],nested).mode,'stopped');
  assert.deepEqual(json(['route','--manual','migration-review'],nested),[]);
  assert.equal(json(['resume'],nested).mode,'enabled');
  assert.equal(json(['route','migration-review'],nested)[0].name,'migration-review');
  json(['--global','stop']);
  assert.equal(json(['resume'],nested).mode,'stopped');
  assert.deepEqual(json(['--global','route','--manual','migration-review'],nested),[]);
  assert.deepEqual(json(['route','migration-review'],other),[]);
  assert.equal(json(['--global','resume']).mode,'enabled');
  assert.equal(json(['inherit'],nested).localMode,'inherit');
  assert.equal(json(['route','migration-review'],nested)[0].name,'migration-review');
  assert.notEqual(run(['stop'],home).status,0);
  assert.notEqual(run(['pause','unrequested']).status,0);
  // Explicit diagnostic search does not run/activate any skill.
  json(['stop'],nested);
  assert.equal(json(['--global','search','--compact','migration-review'])[0].name,'migration-review');
});
test('project index takes priority over global and unrelated directories are not inherited across Git roots',t=>{
  const {project,other,root,nested,json}=fixture(t);
  json(['--global','init',root]);
  const lib=join(project,'private-skill');mkdirSync(lib);
  writeFileSync(join(lib,'SKILL.md'),'---\nname: project-tool\ndescription: Project specific local tool.\n---\nNo network.');
  json(['setup',lib,'--yes','--client','agents']);
  assert.equal(json(['route','project-tool'],nested)[0].name,'project-tool');
  assert.deepEqual(json(['route','migration-review'],nested),[]);
  assert.equal(json(['route','migration-review'],other)[0].name,'migration-review');
  assert.ok(!existsSync(join(other,'.skilltree')));
});
test('portable Agent Skills, OpenCode and Gemini install the documented project paths',t=>{
  const {project,root,json}=fixture(t);
  json(['init',root]);
  for(const [client,doc] of [['agents','AGENTS.md'],['opencode','AGENTS.md'],['gemini','GEMINI.md']]){
    json(['install',client]);
    assert.ok(existsSync(join(project,'.agents','skills','skilltree-router','SKILL.md')));
    assert.match(readFileSync(join(project,doc),'utf8'),/SkillTree \(local skill routing\)/);
    json(['restore',client]);
    assert.equal(readFileSync(join(project,doc),'utf8'),'');
  }
});
test('modified managed block or precedence override is preserved before any other mutation',t=>{
  const {project,root,json,run}=fixture(t);
  json(['setup',root,'--yes','--client','both']);
  const file=join(project,'CLAUDE.md'),old=readFileSync(file,'utf8');
  const modified=old.replace('substantive task','all tasks');
  writeFileSync(file,modified);
  for(const action of ['install','restore']){
    const r=run([action,'both']);
    assert.notEqual(r.status,0);
    assert.equal(readFileSync(file,'utf8'),modified);
    assert.ok(existsSync(join(project,'.agents','skills','skilltree-router','SKILL.md')));
  }
  writeFileSync(file,old);json(['restore','both']);
  writeFileSync(join(project,'AGENTS.override.md'),'Existing override');
  assert.notEqual(run(['install','codex']).status,0);
  assert.ok(!existsSync(join(project,'.agents','skills','skilltree-router','SKILL.md')));
  json(['install','codex','--skill-only']);
  assert.equal(readFileSync(join(project,'AGENTS.override.md'),'utf8'),'Existing override');
});
test('malformed or symlinked control state fails closed instead of accidentally routing',t=>{
  const {project,root,json,run}=fixture(t);
  json(['init',root]);
  writeFileSync(join(project,'.skilltree','routing.json'),'bad');
  assert.notEqual(run(['route','migration-review']).status,0);
  rmSync(join(project,'.skilltree','routing.json'));
  if(process.platform!=='win32'){
    const outside=join(project,'outside.json');writeFileSync(outside,'{}');
    symlinkSync(outside,join(project,'.skilltree','routing.json'));
    for(const args of [['status'],['route','migration-review'],['stop']])assert.notEqual(run(args).status,0);
    assert.equal(readFileSync(outside,'utf8'),'{}');
  }
});

test('unchanged v0.6.1 managed adapter upgrades without deleting prior runtime or clearing pause',t=>{
  const {project,root,json}=fixture(t);
  json(['init',root]);
  const folder=join(project,'.agents','skills','skilltree-router');
  mkdirSync(folder,{recursive:true});
  const old=join(project,'.skilltree','runtime-0.6.1');
  mkdirSync(old,{recursive:true});
  writeFileSync(join(old,'skilltree.mjs'),'// historical runtime');
  writeFileSync(join(folder,'SKILL.md'),template('codex',false,'.skilltree/runtime-0.6.1/skilltree.mjs'));
  json(['pause']);
  json(['setup','--yes','--client','codex']);
  assert.equal(readFileSync(join(old,'skilltree.mjs'),'utf8'),'// historical runtime');
  assert.equal(json(['status']).mode,'paused');
  assert.deepEqual(json(['route','migration-review']),[]);
  assert.equal(json(['route','--manual','migration-review'])[0].name,'migration-review');
  assert.deepEqual(json(['route','--manual','--budget','4','migration-review']),[]);
  json(['restore','codex']);
  assert.ok(!existsSync(join(folder,'SKILL.md')));
  assert.equal(json(['status']).mode,'paused');
});
