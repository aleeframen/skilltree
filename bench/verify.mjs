import {readFileSync} from 'node:fs';
import {deepStrictEqual,ok,equal} from 'node:assert/strict';
import {measuredReport} from './measured.mjs';
import {graph} from './report.mjs';

const read=name=>readFileSync(new URL(name,import.meta.url),'utf8');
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
