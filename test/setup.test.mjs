import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,existsSync,mkdirSync,writeFileSync,rmSync,realpathSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const entry=fileURLToPath(new URL('../skilltree.mjs',import.meta.url));
test('fresh evaluation agrees with the public figures',()=>{
  const {size,records}=JSON.parse(readFileSync(new URL('../bench/data/adoption.json',import.meta.url)));
  assert.equal(size,3727);
  assert.equal(new Set(records.map(r=>r.query)).size,36);
  const targeted=records.filter(r=>r.accepted.length);
  assert.equal(targeted.length,24);
  assert.equal(targeted.filter(r=>r.rank===1).length,16);
  assert.equal(targeted.filter(r=>r.rank>0).length,17);
  assert.equal(records.filter(r=>!r.accepted.length&&r.returned).length,2);
  assert.ok(records.every(r=>r.rank>=0&&r.rank<=r.returned&&r.returned<=3&&r.tokens>0));
});
function fixture(t){
  const home=realpathSync.native(mkdtempSync(join(tmpdir(),'tree setup ')));
  t.after(()=>rmSync(home,{recursive:true,force:true}));
  const cwd=join(home,'app');
  mkdirSync(cwd);
  const library=join(home,'.codex','skills'),source=join(library,'sql');
  mkdirSync(source,{recursive:true});
  writeFileSync(join(source,'SKILL.md'),'---\nname: sql-review\ndescription: Review SQL migrations.\n---\nCheck existing data.');
  const run=(args,input='',bin=entry)=>spawnSync(process.execPath,[bin,...args],{input,cwd,encoding:'utf8',env:{...process.env,HOME:home,USERPROFILE:home}});
  function cli(...args){
    const r=run(args);
    assert.equal(r.status,0,r.stderr);
    return JSON.parse(r.stdout);
  }
  return {home,cwd,library,run,cli};
}
test('discovery and cancellation make no project changes',t=>{
  const {cwd,library,run,cli}=fixture(t);
  assert.deepEqual(cli('discover'),[library]);
  const r=run(['setup'],'1\nboth\nn\n');
  assert.equal(JSON.parse(r.stdout).cancelled,true);
  assert.equal(existsSync(join(cwd,'.skilltree')),false);
  assert.equal(run(['setup','--yes','--client','invalid']).status,1);
});
test('guided setup creates stable adapters and supports reruns and restore',t=>{
  const {cwd,run,cli}=fixture(t);
  const result=run(['setup'],'all\nboth\ny\n');
  assert.equal(result.status,0,result.stderr);
  assert.equal(JSON.parse(result.stdout).indexed,1);
  const file=join(cwd,'.agents','skills','skilltree-router','SKILL.md');
  const bin=readFileSync(file,'utf8').match(/node "([^"]+)"/)[1];
  assert.ok(bin.startsWith(join(cwd,'.skilltree')));
  assert.equal(JSON.parse(run(['route','--compact','sql-review'],'',bin).stdout)[0].name,'sql-review');
  assert.ok(cli('setup','--yes','--client','both').adapters.every(x=>!x.changed));
  cli('restore','both');
  assert.ok(!existsSync(file));
});
test('wizard preserves custom adapters before writing any index',t=>{
  const {cwd,run}=fixture(t);
  const dir=join(cwd,'.claude','skills','skilltree-router');
  mkdirSync(dir,{recursive:true});
  writeFileSync(join(dir,'SKILL.md'),'custom');
  assert.equal(run(['setup','--yes','--client','both']).status,1);
  assert.ok(!existsSync(join(cwd,'.skilltree')));
  assert.equal(readFileSync(join(dir,'SKILL.md'),'utf8'),'custom');
});
