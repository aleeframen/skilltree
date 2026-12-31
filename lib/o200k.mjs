import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';

// Ordinary text only. Vocabulary identity and segmentation follow the
// o200k_base definition in openai/tiktoken, tiktoken_ext/openai_public.py.
export const sha256='446a9538cb6c348e3516120d7c08b09f57c36495e2acfffe59a5bf8b0cfb1a2d';
const initial='[^\\r\\n\\p{L}\\p{N}]?';
const upper='[\\p{Lu}\\p{Lt}\\p{Lm}\\p{Lo}\\p{M}]';
const lower='[\\p{Ll}\\p{Lm}\\p{Lo}\\p{M}]';
const contraction="(?:'[sStTmMdD]|'[rR][eE]|'[vV][eE]|'[lL][lL])?";
const spaces='\\p{White_Space}';
const boundary=new RegExp([
  initial+upper+'*'+lower+'+'+contraction,
  initial+upper+'+'+lower+'*'+contraction,
  '\\p{N}{1,3}', ' ?[^'+spaces+'\\p{L}\\p{N}]+[\\r\\n/]*',
  spaces+'*[\\r\\n]+',spaces+'+(?!'+spaces+')',spaces+'+'
].join('|'),'gu');

export function tokenizer(path){
  const data=readFileSync(path);
  if(createHash('sha256').update(data).digest('hex')!==sha256)
    throw Error('Wrong vocabulary. Supply the original o200k_base.tiktoken file.');
  const ranks=new Map();
  for(const line of data.toString('ascii').trimEnd().split('\n')){
    const [encoded,id]=line.split(' ');
    ranks.set(Buffer.from(encoded,'base64').toString('latin1'),Number(id));
  }
  // Latin-1 makes one JS code unit correspond to one UTF-8 byte.
  function encode(text){
    const ids=[];
    for(const [piece] of text.matchAll(boundary)){
      const key=Buffer.from(piece,'utf8').toString('latin1');
      if(ranks.has(key)){ids.push(ranks.get(key));continue;}
      const parts=key.split('');
      while(parts.length>1){
        let pos=-1,min=Infinity;
        for(let j=1;j<parts.length;j++){
          const rank=ranks.get(parts[j-1]+parts[j]);
          if(rank<min){pos=j;min=rank;}
        }
        if(pos<0)break;
        parts.splice(pos-1,2,parts[pos-1]+parts[pos]);
      }
      for(const p of parts)ids.push(ranks.get(p));
    }
    return ids;
  }
  // Published OpenAI Cookbook token sequences. Fail closed on any mismatch.
  for(const [sample,expected] of [
    ['antidisestablishmentarianism',[493,129901,376,160388,21203,2367]],
    ['2 + 2 = 4',[17,659,220,17,314,220,19]],
    ['お誕生日おめでとう',[8930,9697,243,128225,8930,17693,4344,48669]]
  ]) if(encode(sample).join()!==expected.join())throw Error('Tokenizer reference mismatch');
  return {encode,count:text=>encode(text).length};
}
