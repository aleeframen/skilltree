import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {deepStrictEqual,ok,equal} from 'node:assert/strict';
import {measuredReport} from './measured.mjs';
import {graph} from './report.mjs';

const read=name=>readFileSync(new URL(name,import.meta.url),'utf8');
const args=process.argv.slice(2);
if(args.length){
  if(args.length!==2||args[0]!=='--index')throw Error('Usage: node bench/verify.mjs [--index path/to/index.sqlite]');
  const db=new DatabaseSync(args[1],{readOnly:true});
  try{
    const rows=db.prepare('SELECT name,description FROM skills ORDER BY name,description').all();
    const pairs=rows.map(({name,description})=>[name,description]);
    const digest=createHash('sha256').update(JSON.stringify(pairs)).digest('hex');
    equal(digest,'142e37a53ff964f3c1539d50ab84c197588eddd1080f457367f8d8ee8eb246fa',
      'Skill names or descriptions differ from the published AAS benchmark collection');
    console.log('Verified all 3,727 indexed names and descriptions against the benchmark snapshot.');
  }finally{db.close();}
}
const data=name=>JSON.parse(read('data/counted/'+name+'.json'));
const lookups=data('lookups');
const result=measuredReport(data('renders'),lookups);
deepStrictEqual(result,data('results'));
equal(graph(result),read('../docs/assets/skilltree-scaling.svg').replaceAll('\r\n','\n').trimEnd());
const totals=lookups.sizes.flatMap(s=>s.records);
equal(totals.length,380);
equal(result.points.length,9);
equal(result.points.at(-1).size,3727);
equal(result.expanded.calls,218);
ok(result.points.every(r=>r.calls===18&&r.positives===8&&r.controls===10));
console.table(result.points.map(({size,nativeTokens,routedTokens,min,max,reductionPct})=>
  ({size,nativeTokens,routedTokens,min,max,reductionPct})));
console.log('Verified report arithmetic and SVG against the saved counts. This does not rerun Codex.');
