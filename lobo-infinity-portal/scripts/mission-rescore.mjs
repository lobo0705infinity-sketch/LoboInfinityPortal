import {evaluate} from '../bot/llr/score.mjs'
import {readFileSync,writeFileSync} from 'node:fs'
for(const file of process.argv.slice(2)){
 const a=JSON.parse(readFileSync(file))
 for(const r of a.rows){
  const x=await evaluate(r.code,{mission:'All Comers',audit:true})
  if(!Number.isFinite(x.rawCapability)||x.byPlan.length!==23||!Number.isFinite(x.rawRating))throw Error(r.id+' mismatch')
  r.c=x.rawCapability;r.s=x.scores;r.v=x.values;r.b=x.byPlan;r.avg=x.values.reduce((a,b)=>a+b)/20
 }
 writeFileSync(process.env.OUTPUT+'/'+a.id+'.json',JSON.stringify(a))
 console.log(a.id,a.rows.length)
}
