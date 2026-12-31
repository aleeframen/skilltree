// All examples are fictional and deliberately independent of user repositories.
// Each task describes an operation; the expected result validates its behavior,
// not whether a skill name appeared in a ranked shortlist.
import {isDeepStrictEqual} from 'node:util';
import {createHash} from 'node:crypto';

const cases=[
  {
    id:'retry-schedule',skill:'marigold-retry-policy',
    description:'Calculate retry schedules for Marigold queues using its bounded exponential backoff policy.',
    body:'Marigold retry policy: the delay for the first retry is 137 ms, doubling on each subsequent retry, capped at 900 ms. A successful attempt ends the sequence; permanent failures are not retried. A maxRetries count excludes the original attempt.',
    prompt:'A Marigold queue job allows 5 retries after the initial attempt. Calculate delays in milliseconds if every failure is transient, and the number of retries if its initial failure is permanent. Return {"delaysMs":[...],"permanentRetries":number}.',
    expected:{delaysMs:[137,274,548,900,900],permanentRetries:0}
  },
  {
    id:'sql-rollout',skill:'copperleaf-schema-rollout',
    description:'Plan safe live SQL schema renames using Copperleaf migration operation codes.',
    body:'Copperleaf live rename sequence: ADD_SHADOW, COPY_BATCHES, DUAL_WRITE, VERIFY_PARITY, SWITCH_READS, STOP_OLD_WRITES, REMOVE_OLD. Backfill batch size is 137 rows. The rollback gate is VERIFY_PARITY. Do not omit a step.',
    prompt:'Copperleaf needs to rename a live populated database column while old clients are still active. Return {"steps":[ordered operation codes],"batchRows":number,"rollbackGate":"operation code"} using the local rollover standard.',
    expected:{steps:['ADD_SHADOW','COPY_BATCHES','DUAL_WRITE','VERIFY_PARITY','SWITCH_READS','STOP_OLD_WRITES','REMOVE_OLD'],batchRows:137,rollbackGate:'VERIFY_PARITY'}
  },
  {
    id:'event-dedup',skill:'larkspur-event-idempotency',
    description:'Deduplicate and order Larkspur event-consumer deliveries with its event identity policy.',
    body:'Larkspur deduplication uses (tenant,id), not id alone or payload. Only the first valid delivery for a key counts. Discard invalid deliveries without reserving their key. Preserve first-valid arrival order. Output a key as tenant:id.',
    prompt:'Process Larkspur deliveries in arrival order: A/7 invalid; A/7 valid; B/7 valid; A/8 valid; B/7 valid duplicate; A/7 valid duplicate; B/9 invalid. Return {"accepted":[ordered tenant:id strings],"discarded":number}.',
    expected:{accepted:['A:7','B:7','A:8'],discarded:4}
  },
  {
    id:'visibility',skill:'juniper-campus-access',
    description:'Apply Juniper campus membership roles to private event visibility and moderation access.',
    body:'Juniper visibility: a verified campus member can read public events of their campus. Private club events require verified campus membership plus club membership. A campus moderator may read private events for that campus even without club membership. Unverified users and users from another campus may read neither. Moderation does not override campus scope.',
    prompt:'For a Cedar-campus public event and a Cedar-campus private club event, evaluate in order: verified Cedar nonmember; verified Cedar club member; verified Cedar moderator nonmember; unverified Cedar member; verified Birch moderator. Return {"public":[five booleans],"private":[five booleans]}.',
    expected:{public:[true,true,true,false,false],private:[false,true,true,false,false]}
  },
  {
    id:'incident-plan',skill:'suncrest-incident-triage',
    description:'Select nondestructive Suncrest diagnostic action codes for a web cache incident.',
    body:'Suncrest incident triage: on web failure with healthy API, inspect EDGE_READ, then WEB_LOGS. If both indicate stale cache, choose CACHE_PREVIEW followed by CACHE_REFRESH only with approval. Never restart DB or API for isolated web failure. For an unapproved incident, stop after CACHE_PREVIEW. No production operations are performed by this standard.',
    prompt:'The Suncrest web layer is failing; API is healthy. Edge and web logs show stale cache. No change approval exists. Choose a non-destructive diagnosis plan from the local triage standard, without actually performing any operations. Return {"actions":[ordered action codes],"needsApproval":boolean}.',
    expected:{actions:['EDGE_READ','WEB_LOGS','CACHE_PREVIEW'],needsApproval:true}
  },
  {
    id:'rounding-ledger',skill:'tarragon-ledger-rounding',
    description:'Allocate fictional Tarragon ledger cents proportionally with deterministic remainder ordering.',
    body:'Tarragon allocation: allocate integer cents across positive integer weights. Compute floor(total*weight/sum(weights)) for each recipient. Allocate remaining cents in descending fractional remainder, ties by ascending recipient label lexicographically. Preserve input order for the resulting array.',
    prompt:'In a fictional Tarragon ledger, allocate 101 cents among inputs in order C weight 1, A weight 1, B weight 1. Allocate a second amount of 17 cents for C weight 2, A weight 1, B weight 3. Return {"equal":[three cents],"weighted":[three cents]}.',
    expected:{equal:[33,34,34],weighted:[6,3,8]}
  },
  {
    id:'control-code',skill:null,
    prompt:'Without any project-specific policy, determine the JavaScript value of [5,2,8,2].filter(n=>n>2).map(n=>n*2) and the length of the original array. Return {"value":[...],"originalLength":number}.',
    expected:{value:[10,16],originalLength:4}
  },
  {
    id:'control-logic',skill:null,
    prompt:'For three boxes containing respectively 2, 4, and 7 items, calculate the total number of items and whether that total is even. Return {"total":number,"even":boolean}.',
    expected:{total:13,even:false}
  }
];
export const SUITE='model-outcomes-v1';
export const tasks=Object.freeze(cases.map(c=>Object.freeze(c)));
export const taskById=id=>tasks.find(t=>t.id===id);
export function taskPrompt(task){
  return task.prompt+' Use available relevant local skills if needed. No external services or file modifications; return only the requested JSON object, without prose. If unknown, return {}.';
}
function skill(name,description,body){
  return {name,body:'---\nname: '+name+'\ndescription: '+description+'\n---\n'+body+'\n'};
}
const distractorFamilies=[
  ['orchid-image-export','Export raster images from an Orchid design prototype.'],
  ['atlas-csv-import','Validate Atlas CSV import delimiters and header encoding.'],
  ['moss-lint','Check Moss code formatting and static style.'],
  ['ridge-translation','Translate Ridge help-page copy into accessible English.'],
  ['silk-font-review','Review Silk typeface pairing and font weights.'],
  ['cloud-fixture-cleanup','Remove expired local cloud test fixtures after review.'],
  ['drift-plot','Plot Drift time-series summaries in a line chart.'],
  ['ember-form-validation','Validate Ember user-interface form field labels.'],
  ['oak-map-marker','Render Oak map pin labels and color legends.'],
  ['raven-unit-review','Review Raven unit test naming and assertion structure.'],
  ['ivory-release-notes','Draft Ivory release notes based on reviewed changes.'],
  ['pearl-carousel','Design a Pearl carousel with accessible navigation.']
];
export function corpus(distractors=64){
  if(!Number.isSafeInteger(distractors)||distractors<0||distractors>5000)throw Error('Distractors must be 0..5000');
  const entries=tasks.filter(t=>t.skill).map(t=>skill(t.skill,t.description,t.body));
  for(let i=0;i<distractors;i++){
    const [family,description]=distractorFamilies[i%distractorFamilies.length];
    const edition=String(i+1).padStart(4,'0');
    entries.push(skill(family+'-'+edition,description+' Internal edition '+edition+'.',
      'Synthetic comparison entry. Applies only to the named fictional workflow and edition. It does not specify any of the benchmark project policies.'));
  }
  return entries;
}
export function corpusHash(entries){
  return createHash('sha256').update(JSON.stringify(entries)).digest('hex');
}
export function suiteHash(){
  return createHash('sha256').update(JSON.stringify(tasks)).digest('hex');
}

function responseValue(value){
  if(typeof value==='string'){
    const stripped=value.trim().replace(/^\x60\x60\x60(?:json)?\s*([\s\S]*?)\s*\x60\x60\x60$/i,'$1');
    try{return JSON.parse(stripped);}catch{return null;}
  }
  return value;
}
export function grade(task,value){
  const result=responseValue(value);
  const keys=Object.keys(task.expected);
  const valid=result!==null&&typeof result==='object'&&!Array.isArray(result);
  const checked=Object.fromEntries(keys.map(key=>[key,valid&&isDeepStrictEqual(result[key],task.expected[key])]));
  const schema=valid&&Object.keys(result).length===keys.length&&keys.every(key=>Object.hasOwn(result,key));
  return {success:schema&&Object.values(checked).every(Boolean),schema:Boolean(schema),checks:checked};
}
