import { readFileSync } from 'node:fs';
import { ALGOS, normalise } from './algos.mjs';
import { REF } from './ref.mjs';
const blk=(t)=>t.match(/```json\s*\n([\s\S]*?)```/)?.[1]??t;
for (const a of ALGOS){
  const ref=REF[a.name](a.globals()).map(s=>normalise(s));
  const c=JSON.parse(blk(readFileSync(`out/c-${a.name}.txt`,'utf8'))).map(normalise);
  let badVars=0, first=null;
  ref.forEach((r,i)=>{const g=c[i]; if(!g) return; for(const k of Object.keys(r.vars)){ if(['n','x','s'].includes(k))continue; if(JSON.stringify(r.vars[k])!==JSON.stringify(g.vars?.[k]) ){badVars++; first??=`step ${i+1} line ${r.line} ${k}: ref ${JSON.stringify(r.vars[k])} got ${JSON.stringify(g.vars?.[k])}`; break;}}});
  console.log(a.name, 'steps w/ var mismatch:', badVars, first??'');
}
const m=JSON.parse(blk(readFileSync('out/c-MergeSort.txt','utf8')));
const r=REF.MergeSort(ALGOS[3].globals());
console.log('ref', r.slice(62,68).map(s=>s.line).join(), 'got', m.slice(62,68).map(s=>s.line).join());
