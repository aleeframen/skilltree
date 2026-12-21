// New task wording frozen before measuring v0.6.0. Accepted IDs are explicit.
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {tokenizer} from './o200k.mjs';

const cases=[
 ['I need to move a legacy AngularJS app to modern Angular in stages','angular-migration'],
 ['Our PostgreSQL instance needs a schema for thousands of storefronts','postgresql'],
 ['Provision a private VPC with Terraform on AWS','terraform-aws','terraform-skill'],
 ['Harden a Kubernetes cluster before exposing it to customers','kubernetes-hardening','kubernetes-ops'],
 ['Wire Redis and a worker into my Docker Compose stack','docker-compose','docker-expert'],
 ['Let my Unity enemies navigate around obstacles with a baked mesh','unity-navmesh'],
 ['Ship my Godot game as a Windows executable','godot-export'],
 ['Prototype a signup flow with components in Figma','figma','figma-designer'],
 ['Build a reusable color and spacing system in Tailwind','tailwind-design-system','tailwind-patterns'],
 ['Turn these service interactions into a Mermaid sequence diagram','mermaid-expert'],
 ['Write a failing test before implementing the new endpoint','test-driven-development'],
 ['Modernize this screen to remove deprecated SwiftUI calls','update-swiftui-apis','write-swift'],
 ['Plan a five day trip to Kyoto with trains and hotels','travel-planner'],
 ['Prepare a podcast episode with alternating speakers','podcast-generation','ai-podcast-voiceover'],
 ['Condense this meeting transcript into decisions and owners','meeting-notes','meeting-distiller-pro'],
 ['Choose monthly pricing tiers for my subscription product','pricing','pricing-strategy'],
 ['Write conversion copy for our new homepage hero','copywriting','copywriting-psychologist'],
 ['Draft a cold email to a potential distribution partner','cold-email'],
 ['Model three years of cash flow for a seed stage startup','startup-financial-modeling','startup-business-analyst-financial-projections'],
 ['Create a marketing plan for the summer launch','marketing-plan'],
 ['Improve conversion during our product onboarding flow','onboarding-cro','onboarding'],
 ['Write a changelog entry for the latest bug fixes','changelog-entry','changelog-updates'],
 ['Apply our brand guidelines to the design of this handout','brand-guidelines','brand-templates'],
 ['Coordinate incident response during an ongoing service outage','incident-response','incident-management','incident-responder'],
 ['Thanks for the quick reply'],['What is seven times nine'],['Please pause for a moment'],
 ['Which month follows February'],['Can you repeat the last sentence'],['I meant the second one'],
 ['No changes needed today'],['How many letters are in banana'],['Could you say that more slowly'],
 ['Just checking whether you are there'],['What color is a ripe lemon'],['That answers my question']
];
const [project,vocab]=process.argv.slice(2);
if(!project||!vocab)throw Error('Usage: node bench/adoption.mjs PROJECT VOCAB');
const {count}=tokenizer(vocab);
const cli=fileURLToPath(new URL('../skilltree.mjs',import.meta.url));
const call=(...args)=>execFileSync(process.execPath,[cli,'--project',resolve(project),...args],{encoding:'utf8',maxBuffer:50000000});
const rows=JSON.parse(call('list','--cached'));
const names=new Set(rows.map(r=>r.name));
const records=cases.map(([query,...accepted])=>{
  if(accepted.some(n=>!names.has(n)))throw Error('Missing target for '+query);
  const raw=call('search','--cached','--compact','--',query);
  const matches=JSON.parse(raw);
  return {query,accepted,returned:matches.length,rank:matches.findIndex(r=>accepted.includes(r.name))+1,tokens:count(raw)};
});
console.log(JSON.stringify({size:rows.length,records},null,2));
