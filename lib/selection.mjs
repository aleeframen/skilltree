import {dirname} from 'node:path';

export function provenance(rows,roots,sources={}){
  const known=new Set(roots);
  for(const row of rows){
    let root=dirname(row.path);
    while(!known.has(root)){
      const parent=dirname(root);
      if(parent===root){root=undefined;break;}
      root=parent;
    }
    row.root=root;
    const labels=root && sources[root];
    if(labels){
      row.collection=labels.collection;
      for(const key of ['author','source','license'])if(!row[key] && typeof labels[key]==='string')row[key]=labels[key];
    }
  }
  return rows;
}

export function duplicates(rows){
  const result=[];
  for(const key of ['name','digest']){
    for(const group of Object.values(Object.groupBy(rows.filter(r=>r[key]),r=>r[key].toLowerCase()))){
      if(group.length>1)result.push({kind:key==='name'?'name':'instructions',name:group[0].name,
        names:group.map(r=>r.name),paths:group.map(r=>r.path)});
    }
  }
  return result;
}

export function shortlist(rows,limit,eligible,keep=false){
  const out=[],seen=new Set();
  for(const row of rows){
    if(!keep && row.digest && seen.has(row.digest))continue;
    if(!eligible(row.path))continue;
    if(row.digest)seen.add(row.digest);
    out.push(row);
    if(out.length===limit)break;
  }
  return out;
}

export function compatibility(rows,names){
  if(!names.length)throw Error('Specify skill names to check');
  const selected=new Set(names),issues=[],seen=new Set();
  const byName=Object.groupBy(rows,r=>r.name);
  for(const name of selected){
    const options=byName[name]??[];
    if(options.length!==1){
      issues.push({name,problem:options.length?'ambiguous':'unknown'});
      continue;
    }
    const row=options[0];
    for(const target of row.requires??[])if(!selected.has(target))
      issues.push({name,problem:'missing dependency',target});
    for(const target of row.conflicts??[])if(selected.has(target)){
      const pair=[name,target].sort(),key=JSON.stringify(pair);
      if(!seen.has(key))issues.push({problem:'declared conflict',pair});
      seen.add(key);
    }
  }
  return {issues,matchingInstructions:duplicates(rows.filter(r=>selected.has(r.name))).filter(g=>g.kind==='instructions')};
}

export const compact = matches => JSON.stringify(matches.map(({name,path})=>({name,path})));

// Count complete serialized responses so escaping and punctuation are included.
export function budgeted(rows,budget,count=Buffer.byteLength,compact=false){
  const size=items=>count(JSON.stringify(items)+'\n');
  if(!Number.isSafeInteger(budget)||budget<size([]))throw Error('Budget too small for an empty JSON response or invalid');
  const out=[];
  for(const {name,path} of rows){
    if(size([...out,{name,path}])>budget)break;
    out.push({name,path});
  }
  if(!compact)for(const key of ['groups','description'])for(let i=0;i<out.length;i++){
    out[i][key]=rows[i][key];
    if(size(out)>budget)delete out[i][key];
  }
  return JSON.stringify(out);
}
