import { DatabaseSync } from 'node:sqlite';
import { resolve,join } from 'node:path';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { scan,list } from '../lib/catalog.mjs';
import { classify } from '../lib/classify.mjs';
import { buildRouter } from '../lib/rank.mjs';
import { panel,unrelated } from './panel.mjs';
import { extras } from './extras.mjs';

const [index,core,anthropic,openai]=process.argv.slice(2);
if(!openai)throw Error('Usage: node bench/libraries.mjs AAS_INDEX AAS_CORE_MODULE_DIR ANTHROPIC_SKILLS OPENAI_CURATED');
const revision='b73b14ee447e54fc4f8d65cd9319157aa8fa3a28';
const files={
  "anthropics/skills": {
    "docx": "a95379e1bb058bbca8c51edbd30de4d31ae4785b",
    "pdf": "9f606f1cd68dcab9dabb75b548e90c1de028b8a2",
    "pptx": "6857031b6d9942039b9fe1871887910e8f5c5ff5",
    "xlsx": "419ecd344b776826107eef93a9727af3772cb755",
    "frontend-design": "a5333457c414d20d625f307df945842c0952ecc3",
    "webapp-testing": "4726215301db64a0cc4d41fc3219c61f37a30f4a"
  },
  "openai/skills": {
    "gh-fix-ci": "76bdeb6a7bff93cbe924c0652f1fd7a3c3ffc46c",
    "gh-address-comments": "0ee19e080dc9f0b082157080d1e65511ddc49e7e",
    "playwright": "77c01afb31aa602d0b002ae2438c2b67f0335fcb",
    "screenshot": "1d967bfb1d7d38874147b5810f2a19677bc3161b",
    "transcribe": "757576f9bbd1782f14fcc28ca85159139a2b8fa5",
    "openai-docs": "ec6a2b06e4bca7b08e27c7be3ae512bc97008e8c"
  }
};
const db=new DatabaseSync(index,{readOnly:true});
const base=db.prepare('SELECT name,description FROM skills ORDER BY name,description').all();
db.close();
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const digest=hash(base.map(r=>[r.name,r.description]));
if(digest!=='142e37a53ff964f3c1539d50ab84c197588eddd1080f457367f8d8ee8eb246fa')throw Error('Expected the published AAS snapshot');
const require=createRequire(import.meta.url);
const dir=resolve(core);
const pins={
  'canonical-json.js':'4fff6ea8630722eeb15948567a7716c8234978fb5ce94b29edf93f3f5013d46e',
  'normalize.js':'308e89ff9ccf754f0872c900e2605b1083940771fd3fb5e5864b9c7adb32bd5f',
  'ontology.v1.json':'aaecc6a7e1b5fc7d1f8d5577b797982974aca2642e2d716e05fa2aab6a4fa885',
  'search-guidance.js':'2cb8f65ddd93e71fbbc9765be29a98949a79dfa5f2c5d2b797051617a3663a27',
  'search.js':'b779c114cca263aa7a2f99c7204e85e00e34198e9bb7fbe0b8eb6c90ad2e4b60',
  'skill-index.js':'7d3269ca0e07521507ef106ea80c556d1aacba84a4fdd1a51541c4fb6291e3f6',
  'topic-index.js':'b23ce8a8f598ce7ad915f98ad5dee425fcab49927c9346d659edd78888e1adaa'
};
for(const [file,pin] of Object.entries(pins)){
  const text=readFileSync(join(dir,file),'utf8').replaceAll('\r\n','\n');
  if(createHash('sha256').update(text).digest('hex')!==pin)throw Error('Unexpected AAS revision for '+file);
}
const {searchSkills}=require(join(dir,'search.js'));
const {catalogTokensV1,sortedUnique}=require(join(dir,'normalize.js'));
const catalog={skills:base.map(({name,description})=>({id:name,name,description,category:'',tags:[],triggers:[],
  searchTokens:sortedUnique(catalogTokensV1([name,description]))}))};
const prepare=(rows,origin)=>rows.map(({name,description})=>({name,description,origin,path:origin+'/'+name,
  groups:classify({name,description})}));
const aas=prepare(base,'aas');
const router=rows=>{
  const rank=buildRouter(rows);
  return query=>rank(query,{mode:'adaptive',limit:20});
};
const tasks=[...panel,...extras,...unrelated.map(q=>[q,null])];
const short=['python argparse','python packaging','python csv newline','multiprocessing queue',
  'python subprocess stderr','sqlite returning','python zip','python performance','rust bufwriter',
  'rust ffi layout','cargo features','rust clap'].map((q,i)=>[q,...panel[i].slice(1)]);
function score(search,questions=tasks){
  let hits3=0,hits20=0,controlMatches=0,targets=0,controls=0;
  const flags=questions.map(([q,,...answers])=>{
    const query=q.replace(/[^\p{L}\p{N} -]/gu,' ').trim().replace(/\s+/g,' ');
    const rows=search(query);
    if(!answers.length){
      controls++;
      if(rows.length)controlMatches++;
      return rows.length?'Y':'N';
    }
    targets++;
    const rank=rows.findIndex(r=>answers.includes(r.name));
    if(rank>=0)hits20++;
    if(rank>=0&&rank<3)hits3++;
    return rank<0?'-':rank<3?'A':'B';
  }).join('');
  return {targets,controls,hits3,hits20,controlMatches,flags};
}
const rank=router(aas);
const results={skilltree:score(rank)},keywords={skilltree:score(rank,short)};
for(const matchMode of ['any','all']){
  const search=query=>searchSkills(catalog,{query,matchMode,limit:20}).results;
  results[matchMode]=score(search);
  keywords[matchMode]=score(search,short);
  // Literal matching is per item. Test whether any target would qualify on
  // any page without iterating thousands of unrelated matches per request.
  results[matchMode].eligibleTargets=tasks.filter(([q,,...answers])=>{
    if(!answers.length)return false;
    const skills=catalog.skills.filter(r=>answers.includes(r.name));
    const query=q.replace(/[^\p{L}\p{N} -]/gu,' ').trim().replace(/\s+/g,' ');
    return searchSkills({skills},{query,matchMode}).totalMatches>0;
  }).length;
}
const samples=[
  ['anthropics/skills',anthropic,['Format a Word document with a table of contents','Merge PDF files and rotate pages',
    'Create slides for a PowerPoint presentation','Clean a spreadsheet and fix Excel formulas',
    'Design a distinctive frontend landing page','Test a local web application with Playwright']],
  ['openai/skills',openai,['Debug failing GitHub Actions CI checks','Address review comments on a pull request',
    'Automate a browser from the terminal using Playwright','Capture a desktop screenshot of a window',
    'Transcribe audio with speaker labels','Find current official OpenAI API documentation']]
];
const mixed=[...aas],probes=[],sampleDigests={};
const expected={
  'anthropics/skills':'8078321ea0ea4c90f6955a3159cf6f39506b1205de1df962e666a998b98964ee',
  'openai/skills':'10922d5213923b5f06017c302dd80a76e89a24e4dae004161988c051f4a11c13'
};
for(const [repo,root,questions] of samples){
  const names=Object.keys(files[repo]);
  const temp=new DatabaseSync(':memory:');
  scan(temp,names.map(n=>join(root,n)));
  const rows=prepare(list(temp),repo);
  temp.close();
  if(!names.every(n=>rows.some(r=>r.name===n)))throw Error('Missing sample in '+repo);
  sampleDigests[repo]=hash(rows.map(r=>[r.name,r.description]));
  if(sampleDigests[repo]!==expected[repo])throw Error('Sample metadata differs from the published snapshot for '+repo);
  mixed.push(...rows);
  const single=router(rows);
  names.forEach((name,i)=>probes.push({repo,name,query:questions[i],single:single(questions[i]).slice(0,3).some(r=>r.name===name)}));
}
const combined=router(mixed);
for(const p of probes){
  const top=combined(p.query).slice(0,3);
  p.mixed=top.some(r=>r.name===p.name&&r.origin===p.repo);
  p.nameOnly=top.some(r=>r.name===p.name);
}
console.log(JSON.stringify({revision,digest,results,keywords,sampleDigests,mixedSize:mixed.length,probes},null,2));
