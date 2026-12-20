import {writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';

const fmt=(n,d=0)=>n==null?'—':n.toLocaleString('en-US',{maximumFractionDigits:d});
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const blue='#3455c5',green='#007665',ink='#16283e',muted='#4d6176';

export function graph(d,estimate=true){
  const measured=d.kind==='counted';
  if(measured)estimate=true;
  const p=d.points, end=p.at(-1);
  const a=measured?'nativeTokens':estimate?'nativeTokenEstimate':'nativeBytes';
  const b=measured?'routedTokens':estimate?'routedTokenEstimate':'routedBytes';
  const divisor=estimate?1:1000;
  const max=Math.max(...p.flatMap(r=>[r[a],r[b]]))/divisor;
  const step=estimate?Math.max(100,Math.ceil(max/5000)*1000):Math.max(1,Math.ceil(max/25)*5);
  const ticks=Math.ceil(max/step);
  const x=n=>100+817*Math.log(n/p[0].size)/(Math.log(end.size/p[0].size)||1);
  const y=v=>488-282*v/divisor/(step*ticks);
  const txt=(u,v,t,size=16,fill=ink,w=500,align='start')=>`<text x="${u}" y="${v}" font-size="${size}" font-weight="${w}" fill="${fill}" text-anchor="${align}">${esc(t)}</text>`;
  const unit=measured?'tokens':estimate?'estimated tokens':'kB';
  const title=estimate?'Tokens used for skill discovery':'Skill discovery text by collection size';
  const change=100*(end[a]-end[b])/end[a];
  let s=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1140 648" width="1140" height="648" font-family="Inter,Segoe UI,Arial,sans-serif" role="img" aria-labelledby="title desc">
  <title id="title">${measured?'Counted ':estimate?'Estimated ':''}${title.toLowerCase()}</title>
  <desc id="desc">At ${end.size} skills the native list uses ${end[a]/divisor} ${unit}, versus ${end[b]/divisor} with one isolated lookup. This excludes model answers.</desc>
  <rect width="1140" height="648" rx="20" fill="#f7f9fc"/>
  <path d="M52 30v20m0-11 10-9m-10 9-10-9" fill="none" stroke="${green}" stroke-width="4" stroke-linecap="round"/>
  ${txt(77,46,'SKILLTREE    /    CODEX CLI     •     LOCAL BENCHMARK',15,green,700)}
  ${txt(42,98,title,37,ink,700)}
  ${txt(43,132,measured?'Native Codex vs. isolated SkillTree, including the adapter, command and CLI output.':'Native Codex without SkillTree vs. isolated SkillTree with one modeled lookup.',19,muted)}
  ${txt(44,180,measured?'Discovery tokens (o200k_base)':estimate?'Estimated tokens used':'Text size (kB)',16,muted,600)}
  ${txt(1090,65,fmt(Math.abs(change),1)+'% '+(change<0?'more':estimate?'fewer':'less'),33,green,700,'end')}
  ${txt(1090,93,(measured?'tokens':estimate?'est. tokens':'text')+' at '+fmt(end.size)+' skills',16,muted,500,'end')}`;
  for(let i=0;i<=ticks;i++){
    const yy=y(i*step*divisor);
    s+='<path d="M100 '+yy+'H917" stroke="#d9e1eb"/>'+txt(82,yy+6,fmt(i*step),16,muted,500,'end');
  }
  for(const r of p)s+=txt(x(r.size),518,fmt(r.size),16,muted,500,'middle');
  for(const [key,color,label] of [[a,blue,'Native Codex'],[b,green,'With SkillTree']]){
    s+='<polyline fill="none" stroke="'+color+'" stroke-width="4" stroke-linejoin="round" points="'+p.map(r=>x(r.size)+','+y(r[key])).join(' ')+'"/>';
    for(const r of p)s+='<circle cx="'+x(r.size)+'" cy="'+y(r[key])+'" r="5.7" stroke="#fff" stroke-width="2" fill="'+color+'"><title>'+fmt(r.size)+' skills · '+label+' · '+fmt(r[key]/divisor,2)+' '+unit+'</title></circle>';
    const yy=y(end[key]);
    s+=txt(943,yy-4,label,18,color,700)+txt(943,yy+19,fmt(end[key]/divisor,2)+(estimate?' tokens':' kB'),16,color);
  }
  return s+txt(508,555,'Number of skills  ·  log scale',17,ink,600,'middle')+
    '<path d="M42 574H1098" stroke="#d9e1eb"/>'+
    txt(42,602, d.client+'   /   '+d.positives+' targeted tasks + '+d.controls+' controls   /   Mean lookup size per collection',15,muted)+
    txt(42,626,measured?'Tokenized locally. Excludes specialist files, tool framing, conversation history and model output. No billing data.':estimate?'Estimated at 4 UTF-8 bytes per token. Discovery only. No live model usage or billing data.':'Discovery text only. Excludes specialist instructions, model output and tool protocol. No live usage measured.',15,muted)+'</svg>';
}

const table=(heads,rows)=>'<div class="scroll"><table><thead><tr>'+heads.map(h=>'<th>'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
export function html(d){
  let body;
  if(d.kind==='counted'){
    const last=d.points.at(-1), x=d.expanded;
    body=graph(d)+'<h2>Discovery tokens per task</h2>'+
      '<p>Each native count covers the rendered Codex skills section. The isolated count includes '+fmt(d.routerSectionTokens)+' tokens for the section, '+fmt(d.adapterTokens)+' for the adapter and the command and output of one CLI search. The range covers all queries at that size.</p>'+
      table(['Skills','Native visible','Native tokens','SkillTree mean','SkillTree range','Reduction','Top 3 hits','Unwanted'],d.points.map(r=>[fmt(r.size),r.visibleNative,fmt(r.nativeTokens),fmt(r.routedTokens,2),fmt(r.min)+' to '+fmt(r.max),r.reductionPct+'%',r.hits+'/'+r.positives,r.falsePositives+'/'+r.controls]))+
      (x?'<h2>Additional '+x.calls+' searches at '+fmt(last.size)+' skills</h2><p>The router averaged '+fmt(x.routedTokens,2)+' tokens ('+fmt(x.min)+' to '+fmt(x.max)+'). An accepted skill appeared in the top three for '+x.hits+' of '+x.positives+' tasks. '+x.falsePositives+' of '+x.controls+' controls triggered an unwanted suggestion.</p>':'')+
      '<p>These counts apply only to local skill discovery in the tested configuration. They do not measure end-to-end tokens, agent success or cost.</p>';
  }else if(d.kind==='offline'){
    body='<button onclick="flip(this)">Show measured bytes</button><section>'+graph(d)+'</section><section hidden>'+graph(d,false).replaceAll('title desc','title2 desc2').replace('id="title"','id="title2"').replace('id="desc"','id="desc2"')+'</section>'+
      '<h2>Measured text and local search</h2><p>The host can shorten its list as the collection grows. A smaller list does not guarantee the right skill was found. The router sees the entire index.</p>'+
      table(['Skills','Visible native¹','Native bytes','Routed bytes','Less text','Top 3 hits','False hits','Warm p95'],d.points.map(r=>[fmt(r.size),r.visibleNative,fmt(r.nativeBytes),fmt(r.routedBytes),r.reductionPct+'%',r.hits+'/'+d.positives,r.falsePositives+'/'+d.controls,fmt(r.warmP95Ms,3)+' ms']))+
      '<p>¹ Excludes built-in skills. Negative savings indicate overhead. Timings exclude process startup, index construction and agent execution.</p>'+
      '<p>'+(d.coexistRouterVisible?'At full size, keeping both systems active used '+fmt(d.coexistBytes)+' bytes including one lookup.':'When both systems shared the full project directory, Codex omitted the router from its visible list. No lookup was counted for that configuration.')+
      ' An empty user collection used '+fmt(d.baselineBytes)+' bytes. The isolated section used '+fmt(d.routerSectionBytes)+' bytes before the adapter and lookup.</p>';
  }else{
    const s=d.stats;
    body='<h1>Paired model trials</h1><p>'+esc(d.host)+' · '+esc(d.model)+' · '+d.trials.length+' measured executions</p>'+
      table(['Condition','Passed','Input','Cached¹','Output','Tokens / success','Median ms','p95 ms','Router calls²'],Object.entries(s.byCondition).map(([name,r])=>[name,r.successes+'/'+r.trials,fmt(r.input),fmt(r.cached),fmt(r.output),fmt(r.tokensPerSuccess,1),fmt(r.p50Ms),fmt(r.p95Ms),fmt(r.invoked)]))+
      '<p>¹ Included in input. ² Trials with observed router activity.</p><h2>Difference from native</h2>'+
      table(['Condition','Metric','Difference','95% interval'],Object.entries(s.paired).flatMap(([name,r])=>['meanTokens','meanMs','successRate','tokensPerSuccess'].map(k=>[name,k,fmt(r[k].estimate,3),r[k].ci95?.map(x=>fmt(x,3)).join(' to ')??'—'])))+
      '<p>'+esc(s.method.interval)+' Success rates are fractions. Negative token and time differences favor the compared condition.</p>';
  }
  return '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SkillTree evaluation</title><style>body{max-width:1140px;margin:3% auto;padding:0 3%;color:#16283e;font:16px/1.55 system-ui}button{padding:9px 18px;border:0;background:#00695c;color:white;border-radius:6px;cursor:pointer;margin-bottom:15px}svg{width:100%;height:auto}table{border-collapse:collapse;width:100%;white-space:nowrap}td,th{text-align:right;padding:12px;border-bottom:1px solid #dae1ea}th{background:#f3f6fa}td:first-child,th:first-child{text-align:left}.scroll{overflow:auto}p{color:#465a70}@media print{button{display:none}}</style><body>'+body+
    '<script>function flip(b){const s=document.querySelectorAll("section");s[0].hidden=!s[0].hidden;s[1].hidden=!s[0].hidden;b.textContent=s[0].hidden?"Show estimated tokens":"Show measured bytes"}</script></body></html>';
}
export function saveReport(d,dir){
  mkdirSync(dir,{recursive:true});
  writeFileSync(join(dir,'results.json'),JSON.stringify(d,null,2)+'\n');
  writeFileSync(join(dir,'report.html'),html(d));
  if(['offline','counted'].includes(d.kind)) writeFileSync(join(dir,'skilltree-scaling.svg'),graph(d));
}
