import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,realpathSync,mkdirSync,writeFileSync,rmSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {scan,list,fastScan} from '../lib/catalog.mjs';
import {provenance,duplicates,shortlist,budgeted,compatibility} from '../lib/selection.mjs';
import {tokenizer} from '../bench/o200k.mjs';

function fixture(t){
  const home=realpathSync.native(mkdtempSync(join(tmpdir(),'tree5-')));
  const roots=['lib','library'].map(n=>join(home,n));
  const db=new DatabaseSync(':memory:');
  t.after(()=>{db.close();rmSync(home,{recursive:true,force:true})});
  function add(i,name,body,meta=''){
    const dir=join(roots[i],name);
    mkdirSync(dir,{recursive:true});
    const path=join(dir,'SKILL.md');
    writeFileSync(path,'---\nname: '+name+'\ndescription: Review SQL migration changes\n'+meta+'---\n'+body);
    return path;
  }
  const run=(...args)=>JSON.parse(execFileSync(process.execPath,[fileURLToPath(new URL('../skilltree.mjs',import.meta.url)),...args],{cwd:home,encoding:'utf8'}));
  return {roots,db,add,run};
}

test('old database upgrades, partial refresh isolates sibling roots and expires the snapshot',t=>{
  const {roots,db,add}=fixture(t);
  db.exec('CREATE TABLE skills(path TEXT PRIMARY KEY,name TEXT,description TEXT,groups_json TEXT,stamp TEXT)');
  const path=add(0,'a','first');
  add(1,'b','second');
  scan(db,roots);
  assert.ok(list(db)[0].digest);
  rmSync(path);
  add(1,'c','third');
  const r=scan(db,roots,{},roots[0]);
  assert.equal(r.removed,1);
  assert.deepEqual(list(db).map(r=>r.name),['b']);
  assert.equal(fastScan(db,roots).cached,false);
  assert.equal(list(db).length,2);
  assert.throws(()=>scan(db,roots,{},join(roots[1],'b')),/configured/);
});

test('body fingerprints exclude empty bodies, preserve alternate sources and backfill results',t=>{
  const {roots,db,add}=fixture(t);
  add(0,'a','one\r\ntwo','metadata:\n  author: Ada\n  source: upstream\nlicense: MIT\n');
  add(1,'b','one\ntwo  ');
  add(1,'c','different');
  add(0,'d','');
  add(0,'e','');
  scan(db,roots);
  const rows=provenance(list(db),roots,{[roots[0]]:{author:'Team',collection:'Lab'}});
  assert.equal(rows[0].author,'Ada');
  assert.equal(rows[0].source,'upstream');
  assert.equal(rows[0].license,'MIT');
  assert.equal(rows[3].author,'Team');
  assert.equal(rows[0].collection,'Lab');
  assert.equal(duplicates(rows).length,1);
  assert.deepEqual(shortlist(rows,2,()=>true).map(r=>r.name),['a','c']);
  assert.equal(shortlist(rows,5,()=>true,true).length,5);
  assert.equal(shortlist(rows,1,p=>p!==rows[0].path)[0].name,'b');
});

test('check detects missing, ambiguous and conflicting declarations in either direction',t=>{
  const {roots,db,add}=fixture(t);
  add(0,'alpha','first','requires-skills: [helper, beta]\n');
  add(1,'beta','second','conflicts-with: alpha\n');
  add(0,'shared','x');
  add(1,'shared','y');
  scan(db,roots);
  const report=compatibility(list(db),['alpha','beta','unknown','shared']);
  assert.deepEqual(report.issues.map(x=>x.problem),['missing dependency','declared conflict','unknown','ambiguous']);
});

test('budget respects escaped paths, Unicode, framing and complete items',()=>{
  const rows=[{name:'café',path:'a"b',groups:['a'],description:'more text'}];
  const compact=budgeted(rows,500,Buffer.byteLength,true);
  assert.equal(budgeted(rows,Buffer.byteLength(compact)+1),compact);
  assert.equal(budgeted(rows,Buffer.byteLength(compact)),'[]');
  assert.equal(JSON.parse(budgeted(rows,500))[0].description,'more text');
  assert.throws(()=>budgeted(rows,2));
  if(process.env.SKILLTREE_TEST_VOCAB){
    const {count}=tokenizer(process.env.SKILLTREE_TEST_VOCAB);
    for(const n of [5,12,25,100])assert.ok(count(budgeted(rows,n,count)+'\n')<=n);
  }
});

test('CLI indexes independent roots, keeps paths available and filters by origin',t=>{
  const {roots,add,run}=fixture(t);
  add(0,'review-sql','same');
  add(1,'review-sql','same');
  assert.equal(run('init',...roots).total,2);
  assert.equal(run('search','--compact','review-sql').length,1);
  assert.equal(run('search','--compact','--keep-duplicates','review-sql').length,2);
  assert.equal(run('search','--json','--root',roots[1],'review-sql')[0].root,roots[1]);
  assert.equal(run('check','review-sql').issues[0].problem,'ambiguous');
  assert.equal(run('scan',roots[0]).unchanged,1);
  assert.deepEqual(run('search','--budget','4','review-sql'),[]);
});

test('library benchmark summary agrees with the per-query observations',()=>{
  const d=JSON.parse(readFileSync(new URL('../bench/data/libraries.json',import.meta.url)));
  for(const r of [...Object.values(d.results),...Object.values(d.keywords)]){
    const n=regex=>r.flags.match(regex)?.length??0;
    assert.equal(r.targets,n(/[AB-]/g));
    assert.equal(r.controls,n(/[YN]/g));
    assert.equal(r.hits3,n(/A/g));
    assert.equal(r.hits20,n(/[AB]/g));
    assert.equal(r.controlMatches,n(/Y/g));
  }
  assert.equal(d.probes.length,12);
  assert.equal(d.probes.filter(p=>p.mixed).length,9);
});
