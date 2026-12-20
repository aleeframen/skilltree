import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,readFileSync,writeFileSync,existsSync,mkdirSync,rmSync,realpathSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {compareUsage,tokenStudy,compareLogs} from '../bench/tokens.mjs';
import {panel,unrelated} from '../bench/panel.mjs';
import {extras} from '../bench/extras.mjs';

const cli=fileURLToPath(new URL('../skilltree.mjs',import.meta.url));
function scratch(t){
  const dir=realpathSync.native(mkdtempSync(join(tmpdir(),'skilltree-v2-')));
  t.after(()=>rmSync(dir,{force:true,recursive:true}));
  return dir;
}
test('global profiles work across projects and honor changed policy in a warm cache',t=>{
  const home=scratch(t),project=join(home,'project'),src=join(home,'library');
  mkdirSync(project);mkdirSync(src);
  const file=join(src,'SKILL.md');
  writeFileSync(file,'---\nname: juliet\ndescription: Inspect a collection of data\n---');
  const run=(...args)=>{
    const result=spawnSync(process.execPath,[cli,'--global',...args],{encoding:'utf8',cwd:project,
      env:{...process.env,USERPROFILE:home,HOME:home}});
    assert.equal(result.status,0,result.stderr);
    return JSON.parse(result.stdout);
  };
  const check=spawnSync(process.execPath,['-e',"console.log(require('os').homedir())"],{encoding:'utf8',env:{...process.env,USERPROFILE:home,HOME:home}});
  assert.equal(check.stdout.trim(),home);
  run('init',src);
  const target=join(home,'isolated');
  assert.equal(run('profile',target).disabledForNativeDiscovery,1);
  assert.match(readFileSync(join(target,'config.toml'),'utf8'),/enabled = false/);
  const files=run('install','both');
  for(const {file} of files){
    assert.ok(file.startsWith(home));
    assert.match(readFileSync(file,'utf8'),/--global search --json --compact/);
  }
  assert.ok(!existsSync(join(project,'.skilltree')));
  for (const mode of ['adaptive','vector']) assert.equal(run('search','--compact','--mode',mode,'juliet')[0].name,'juliet');
  writeFileSync(file,'---\nname: juliet\ndescription: inspect\ndisable-model-invocation: true\n---');
  assert.deepEqual(run('search','--compact','--cached','juliet'),[]);
  run('restore','both');
  assert.ok(files.every(f=>!existsSync(f.file)));
});

test('paired totals include every turn and reject unmatched trials',()=>{
  const line=(condition,input,output)=>JSON.stringify({host:'test',model:'test',task:'x',repeat:1,condition,input,output});
  const a=line('native',90,10),b=line('routed',20,5);
  assert.equal(compareUsage([a,b,b].join('\n')).savingsPct,50);
  assert.throws(()=>compareUsage(a),/Unpaired/);
});

test('host logs count cache tokens once and ignore non-usage events',()=>{
  const a=JSON.stringify({type:'turn.completed',usage:{input_tokens:45,cached_input_tokens:10,output_tokens:5}});
  assert.equal(compareLogs('codex','{}\n'+a+'\n'+a,a).savingsPct,50);
  const b=JSON.stringify({type:'result',usage:{input_tokens:10,cache_creation_input_tokens:15,cache_read_input_tokens:20,output_tokens:5}});
  assert.equal(compareLogs('claude',b,b).native.total,50);
  assert.throws(()=>compareLogs('codex',a,'{}'));
});
test('expanded panel and token arithmetic keep controls and prompt groups distinct',t=>{
  const dir=scratch(t);
  const prompts=[...panel,...extras].map(r=>r[0]).concat(unrelated);
  assert.equal(new Set(prompts).size,218);
  const files=['native'.repeat(500),'skilltree-router','skilltree-router'+'native'.repeat(500)].map((s,i)=>{
    const p=join(dir,i+'.json');
    writeFileSync(p,JSON.stringify([{content:[{text:'<skills_instructions>'+s+'</skills_instructions>'}]}]));
    return p;
  });
  const report=tokenStudy([],{},false,files);
  assert.equal(report.tests,unrelated.length);
  assert.equal(report.codex.routerOnlyWithLookup,report.codex.routerOnly.tokens+report.meanRoutingOverhead);
  assert.ok(report.codex.coexistSavingsPct<0);
});
