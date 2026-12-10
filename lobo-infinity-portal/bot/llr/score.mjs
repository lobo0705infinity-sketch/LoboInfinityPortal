import {openingText} from './initiative.mjs'
import {edition} from './geist.mjs'
import {percentile, hundredths, population, capabilityLine} from './calibration.mjs'
import {workerData} from 'node:worker_threads'
import {missionFit} from './presentation.mjs'
import {overview} from './overview.mjs'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {decodeArmyCode} from '../../scripts/infinity-army-decode.mjs'
import {states,included} from './packages.mjs'
import {screen,prepare} from './engine.mjs'
import {enumerate,regroup} from './teams.mjs'
import {scenario} from './attrition.mjs'
import {features,plans,score} from './missions.mjs'
const {db,lookup,total,stamp,benchmark}=JSON.parse(gunzipSync(Buffer.from(readFileSync(new URL(workerData?.details?.frozen?'./frozen/catalog.b64':'./catalog.b64',import.meta.url),'utf8'),'base64')))
import {validateInfListLegality} from '../inf-list-legality.mjs'
import {readArtifact} from '../../scripts/benchmark-artifacts.mjs'
let source
const fail=reason=>{throw Error(reason)}
const fmt=x=>x.toFixed(1)
const labels=['Active','Reactive','Orders and deployment','Specialists','Assault','Vision','Electronic warfare','Command']
export async function evaluate(code,details=false,{season17=false}={}){
 const decoded=decodeArmyCode(code),base=db[decoded.sectorialId]
 if(!base||decoded.maxPoints!==300||![1,2,3].includes(decoded.combatGroups.length))fail('format')
 const models=[]
 for(const g of decoded.combatGroups){
  if(!g.members.length||g.reinforcement||g.members.length>20)fail('group')
  for(const m of g.members){
   if(m.modifiers.length>16)fail('custom')
   const key=[m.unitId,m.groupId,m.optionId].join('.'),bundle=base.bundles[key]
   for(const k of bundle||[key]){
    let p=base.models.find(x=>x.key===k)
    if(!p&&season17&&k==='1874.1.1')p=db[107].models.find(x=>x.key===k)
    if(m.modifiers.length){
     if(!p||bundle)fail('custom')
     try{p=await (await import('./upgrades.mjs')).upgrade(decoded,m,p)}catch{fail('custom')}
    }
    if(!p||(!bundle&&p.bundled)||p.gun[0]==null||p.aro[0]==null)fail('profile')
    models.push({...p,group:g.combatGroup,id:models.length+1})
   }
  }
 }
 const points=models.reduce((s,m)=>s+m.points,0)
 const jump=m=>m.skills.includes('G: Jumper')
 if(!details?.frozen && !season17){
  source??=readArtifact(new URL('../../data/infinity-army/benchmark-official-source.json.gz.b64',import.meta.url).pathname)
  const payload=(await source).payloads.find(p=>p.url.endsWith('/'+decoded.sectorialId))
  if(validateInfListLegality({decoded,payload}).status!=='legal')fail('roster')
 }else{
 if(points<290||points>300||models.length>24||models.filter(m=>m.orders.includes('LIEUTENANT')).length!==1||models.reduce((s,m)=>s+m.swc,0)>6.001)fail('roster')

 if(new Set(models.filter(jump).map(m=>m.group)).size>1)fail('group')
 const slots=ms=>ms.filter(m=>m.orders.length&&!jump(m)).length+Number(ms.some(jump))
 if(slots(models)>15||decoded.combatGroups.some(g=>slots(models.filter(m=>m.group===g.combatGroup))>10))fail('group')
 }
 const army={models,chart:base.chart}
 if(enumerate(prepare(models),army.chart).length>600||models.filter(m=>included(m).some(x=>x.kind==='Peripheral Ancillary')).length>4)fail('complexity')
 army.teams=screen(army).teams
 const options=states(army).sort((a,b)=>b.start.total-a.start.total)
 const best=options[0],{ms,start:r}=best
 if(!r.scores.every(Number.isFinite))fail('incomplete')
 const compact={faction:base.name,capability:details?.frozen?r.total:percentile('Capability',r.total),rawCapability:r.total,scores:r.scores,army:base.version,benchmark,stamp,scorer:details?.frozen?'LLR 7.2':'LLR 7.6',rules:'N5.3 / '+edition,catalogDate:stamp.slice(0,10),historicalSeason17:season17}
 if(details?.mission){
  const all=details.mission==='All Comers'
  const selected=all ? plans : plans.filter(p=>p[1].split(' · ')[0].toLowerCase()===details.mission.toLowerCase())
  if(!selected.length)return {issue:'mission'}
  const scenarios=options.map(o=>({ms:o.ms,x:scenario(army,o).run([])}))
  // Give every mission one vote, even if its chart has multiple variants.
  const grouped=new Map()
  for(const p of selected){
   const name=p[1].split(' · ')[0]
   if(!grouped.has(name))grouped.set(name,[])
   grouped.get(name).push(Math.max(...scenarios.map(({ms,x})=>score(p,features(ms,x,p[0],true,p[1])))))
  }
  const values=[...grouped.values()].map(rows=>rows.reduce((a,b)=>a+b,0)/rows.length)
  const teams=army.teams.map(t=>({name:t.name,type:t.type,level:t.level,effect:t.effect,combatGroup:models.find(m=>m.id===t.ids[0]).group,keys:t.ids.map(id=>models.find(m=>m.id===id).key),members:t.members.map(m=>m.name)}))
  const rawRating=hundredths(values.reduce((a,b)=>a+b,0)/values.length)
  const rating=percentile(all?'All Comers':selected[0][1].split(' · ')[0],rawRating)
  return {rating,rawRating,...(details.audit?{scores:r.scores,values,byPlan:[...grouped.values()].flat()}:{}),branches:all?values.length:selected.length,capability:compact.capability,rawCapability:r.total,teams}
 }
 if(!details||details.frozen)return compact
 const {run,pool}=scenario(army,best)
 const risk=pool.map(m=>[m.unitName,run([m.id]).delta]).sort((a,b)=>b[1]-a[1]).slice(0,4)
 const fit=missionFit(plans,options.map(o=>({ms:o.ms,x:scenario(army,o).run([])})),features,score)
 const plan=decoded.combatGroups.length===2&&!ms.some(m=>m.peripheral||jump(m))?regroup(ms,r.teams):null
 const {summary,panels,views:extra,linkedKeys,rankText}=await overview({army,best,options,fit,risk,plan,lookup,total})
 const views={
 capability:['Capability',capabilityLine(r.total)+'\nCompared with '+population.toLocaleString('en-US')+' generated lists. Category points add up to the Capability score.\n\n'+labels.map((l,i)=>l+'  '+r.scores[i]+'/'+[20,15,20,20,10,5,5,5][i]).join('\n')+openingText(ms)+'\n\nMost costly single losses in this opening\n'+risk.map(([n,v])=>n+'  '+fmt(v)+' points lost').join('\n')+'\n\nArmy '+base.version+' · '+benchmark+' · '+stamp.slice(0,10)+'\nRank among '+total+' benchmark states. Linked figures require an available L2+ team. Capability is a checklist score.'],
 ...extra
 }
 return {...compact,summary,panels,linkedKeys,rankText,views:Object.fromEntries(Object.entries(views).map(([k,[label,content,embeds]])=>[k,{label,payload:embeds?{content,embeds}:content.length<=1990?{content}:{content:content.slice(0,1930)+'… See the full breakdown attached.',files:[{name:k+'.txt',attachment:Buffer.from(content)}]}}]))}
}
