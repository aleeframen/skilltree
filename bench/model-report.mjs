const CONDITIONS=['native','routed'];
const STATUS=['ok','wrong','timeout','process-error','output-limit','invalid-events','model-mismatch','unavailable'];
const safeInt=n=>Number.isSafeInteger(n)&&n>=0;
const sum=(rows,field)=>{
  if(!rows.length||rows.some(r=>r[field]==null))return null;
  const x=rows.reduce((acc,r)=>acc+r[field],0);
  if(!Number.isFinite(x))throw Error('Metric overflow: '+field);
  return x;
};
const avg=(rows,field)=>{const total=sum(rows,field);return total==null?null:total/rows.length;};
const count=(rows,fn)=>rows.filter(fn).length;
const rate=(rows,fn)=>rows.length?count(rows,fn)/rows.length:null;

function describe(rows){
  const controls=rows.filter(r=>r.kind==='control'),targets=rows.filter(r=>r.kind==='target');
  const observed=controls.filter(r=>r.specialistObserved!=null);
  const targetsObserved=targets.filter(r=>r.expectedSkillObserved!=null);
  const usageKnown=rows.filter(r=>r.input!=null&&r.output!=null);
  const estimated=rows.filter(r=>r.estimatedUsd!=null);
  const successes=count(rows,r=>r.success);
  const totalTokens=sum(rows,'tokens');
  return {
    trials:rows.length,successes,successRate:successes/rows.length,
    targetSuccessRate:rate(targets,r=>r.success),controlSuccessRate:rate(controls,r=>r.success),
    targetSelectionEvidenceRate:rate(targetsObserved,r=>r.expectedSkillObserved===true),
    targetSelectionEvidenceTrials:targetsObserved.length,
    controlAbstentionEvidenceRate:rate(observed,r=>!r.specialistObserved),
    controlEvidenceTrials:observed.length,
    routerLookupRate:rate(rows.filter(r=>r.routerObserved!=null),r=>r.routerObserved),
    failures:Object.fromEntries(STATUS.map(status=>[status,count(rows,r=>r.status===status)])),
    input:sum(rows,'input'),output:sum(rows,'output'),cachedInput:sum(rows,'cached'),
    cacheWriteInput:sum(rows,'cacheWrite'),reasoningOutput:sum(rows,'reasoning'),
    totalTokens,meanTokens:avg(rows,'tokens'),tokensPerSuccess:successes&&totalTokens!=null?totalTokens/successes:null,
    usageCompleteTrials:usageKnown.length,usageKnownSubtotal:sum(usageKnown,'tokens'),
    meanWallMs:avg(rows,'wallMs'),wallTimeTrials:count(rows,r=>r.wallMs!=null),
    estimatedUsd:sum(rows,'estimatedUsd'),estimatedCostTrials:estimated.length,
    knownEstimatedSubtotalUsd:sum(estimated,'estimatedUsd')
  };
}
function validRow(r){
  if(!r||!CONDITIONS.includes(r.condition)||!STATUS.includes(r.status)||!['target','control'].includes(r.kind)||
    typeof r.profile!=='string'||typeof r.task!=='string'||!safeInt(r.repeat)||r.repeat<1||
    typeof r.success!=='boolean'||r.success!==(r.status==='ok')||
    (r.wallMs==null?r.status!=='unavailable':!Number.isFinite(r.wallMs)||r.wallMs<0))
    throw Error('Invalid trial');
  for(const field of ['input','output','cached','cacheWrite','reasoning','tokens'])if(r[field]!=null&&!safeInt(r[field]))
    throw Error('Invalid trial usage');
  if((r.cached!=null&&r.input!=null&&r.cached>r.input)||(r.cacheWrite!=null&&r.input!=null&&r.cacheWrite>r.input)||
    (r.cached!=null&&r.cacheWrite!=null&&r.input!=null&&r.cached+r.cacheWrite>r.input)||
    (r.reasoning!=null&&r.output!=null&&r.reasoning>r.output)||
    (r.input!=null&&r.output!=null?r.tokens!==r.input+r.output:r.tokens!=null))
    throw Error('Inconsistent usage subtotals');
  if(r.estimatedUsd!=null&&(!Number.isFinite(r.estimatedUsd)||r.estimatedUsd<0))throw Error('Invalid estimated cost');
}
function quantile(sorted,p){
  const index=(sorted.length-1)*p,lo=Math.floor(index);
  return sorted[lo]+(index-lo)*(sorted[Math.ceil(index)]-sorted[lo]);
}
function pairedMetric(pairs,metric,{bootstrap=true}={}){
  const usable=pairs.filter(([a,b])=>metric(a)!=null&&metric(b)!=null);
  if(!usable.length)return {pairs:0,meanDelta:null,ci95:null};
  const diffs=usable.map(([a,b])=>({task:a.task,diff:metric(b)-metric(a)}));
  const groups=Object.values(Object.groupBy(diffs,d=>d.task));
  const meanDelta=diffs.reduce((x,v)=>x+v.diff,0)/diffs.length;
  let ci95=null;
  if(bootstrap&&groups.length>1){
    let seed=0xf56a12b,d=[];
    for(let i=0;i<2000;i++){
      let sum=0,n=0;
      for(let j=0;j<groups.length;j++){
        seed=(Math.imul(seed,1664525)+1013904223)>>>0;
        const g=groups[Math.floor(seed/2**32*groups.length)];
        for(const x of g){sum+=x.diff;n++;}
      }
      d.push(sum/n);
    }
    d.sort((a,b)=>a-b);ci95=[quantile(d,.025),quantile(d,.975)];
  }
  return {pairs:usable.length,taskClusters:groups.length,meanDelta,ci95,
    coverage:usable.length/pairs.length};
}
export function summarize(rows){
  if(!Array.isArray(rows)||!rows.length)throw Error('Expected trials');
  rows.forEach(validRow);
  const profiles=Object.groupBy(rows,r=>r.profile);
  return Object.fromEntries(Object.entries(profiles).map(([profile,trials])=>{
    const pairs=new Map();
    for(const r of trials){
      const key=JSON.stringify([r.task,r.repeat]),pair=pairs.get(key)??{};
      if(pair[r.condition])throw Error('Duplicate paired trial');
      pair[r.condition]=r;pairs.set(key,pair);
    }
    if([...pairs.values()].some(p=>!p.native||!p.routed||p.native.kind!==p.routed.kind))
      throw Error('Incomplete trial pairs; never compare unmatched arms');
    const ordered=[...pairs.values()].map(p=>[p.native,p.routed]);
    const native=ordered.map(p=>p[0]),routed=ordered.map(p=>p[1]);
    const wins=count(ordered,([a,b])=>!a.success&&b.success);
    const losses=count(ordered,([a,b])=>a.success&&!b.success);
    return [profile,{native:describe(native),routed:describe(routed),
      paired:{pairs:ordered.length,routedWins:wins,nativeWins:losses,ties:ordered.length-wins-losses,
        success:pairedMetric(ordered,r=>Number(r.success)),
        totalTokens:pairedMetric(ordered,r=>r.tokens),
        wallMs:pairedMetric(ordered,r=>r.wallMs),
        estimatedUsd:pairedMetric(ordered,r=>r.estimatedUsd)}}];
  }));
}
