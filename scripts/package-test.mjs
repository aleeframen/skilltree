import {execFileSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync,mkdirSync,realpathSync} from 'node:fs';
import {join,dirname,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import assert from 'node:assert/strict';

const dir=realpathSync.native(mkdtempSync(join(tmpdir(),'skilltree-pack-')));
const app=join(dir,'app'),cache=join(dir,'cache');
const windows=process.platform==='win32';
const npm=(args,cwd)=>execFileSync(windows?process.execPath:'npm',[
  ...(windows?[join(dirname(process.execPath),'node_modules/npm/bin/npm-cli.js')]:[]),
  '--offline','--ignore-scripts','--no-audit','--no-fund','--cache',cache,...args
],{cwd,encoding:'utf8',timeout:90000});
try{
  const [pkg]=JSON.parse(npm(['pack','--json','--pack-destination',dir],process.cwd()));
  assert.ok(pkg.files.every(f=>!/(sqlite|tiktoken|^test\/|^bench\/|\.env|\.skilltree)/.test(f.path)));
  mkdirSync(app);
  const archive=join(dir,pkg.filename);
  const result=npm(['exec','--yes','--package='+archive,'--','skilltree','setup',resolve('examples'),'--yes','--client','both'],app);
  assert.equal(JSON.parse(result).indexed,2);
  rmSync(cache,{recursive:true,force:true});
  for(const host of ['.agents','.claude']){
    const adapter=readFileSync(join(app,host,'skills','skilltree-router','SKILL.md'),'utf8');
    const bin=adapter.match(/node "([^"]+)"/)[1];
    const output=execFileSync(process.execPath,[bin,'route','--json','--compact','--','review a database migration'],{cwd:app,encoding:'utf8'});
    assert.equal(JSON.parse(output)[0].name,'migration-review');
  }
  const adapter=readFileSync(join(app,'.agents','skills','skilltree-router','SKILL.md'),'utf8');
  const bin=adapter.match(/node "([^"]+)"/)[1];
  assert.throws(()=>execFileSync(process.execPath,[bin,'benchmark'],{cwd:app,encoding:'utf8',stdio:'pipe'}),e=>/full SkillTree checkout/.test(e.stderr));
  console.log(pkg.filename,pkg.size,'bytes. Both adapters work after npm cache removal.');
}finally{rmSync(dir,{recursive:true,force:true});}
