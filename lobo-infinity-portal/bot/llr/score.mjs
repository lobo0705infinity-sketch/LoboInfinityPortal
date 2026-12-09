import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {decodeArmyCode} from '../../scripts/infinity-army-decode.mjs'
import {states,included} from './packages.mjs'
import {screen,prepare} from './engine.mjs'
import {enumerate,regroup} from './teams.mjs'
import {scenario} from './attrition.mjs'
import {features,plans,score} from './missions.mjs'
const {db,lookup,total,stamp,benchmark}=JSON.parse(gunzipSync(Buffer.from(readFileSync(new URL('catalog.b64',import.meta.url),'utf8'),'base64')))
const fail=reason=>{throw Error(reason)}
const names=ms=>[...new Set(ms.map(m=>m.unitName))].join(', ')||'None'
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
 if(points<290||points>300||models.length>24||models.filter(m=>m.orders.includes('LIEUTENANT')).length!==1||models.reduce((s,m)=>s+m.swc,0)>6.001)fail('roster')
 const jump=m=>m.skills.includes('G: Jumper')
 if(new Set(models.filter(jump).map(m=>m.group)).size>1)fail('group')
 const slots=ms=>ms.filter(m=>m.orders.length&&!jump(m)).length+Number(ms.some(jump))
 if(slots(models)>15||decoded.combatGroups.some(g=>slots(models.filter(m=>m.group===g.combatGroup))>10))fail('group')
 const army={models,chart:base.chart}
 if(enumerate(prepare(models),army.chart).length>600||models.filter(m=>included(m).some(x=>x.kind==='Peripheral Ancillary')).length>4)fail('complexity')
 army.teams=screen(army).teams
 const options=states(army).sort((a,b)=>b.start.total-a.start.total)
 const best=options[0],{ms,start:r}=best
 if(!r.scores.every(Number.isFinite))fail('incomplete')
 const compact={faction:base.name,capability:r.total,scores:r.scores,army:base.version,benchmark,stamp,scorer:'LLR 7.2',rules:'N5.3 / ITS 18 scoring assumptions',catalogDate:stamp.slice(0,10),historicalSeason17:season17}
 if(!details)return compact
 const linked=new Set(r.teams.filter(t=>t.level>=2).flatMap(t=>t.ids))
 const guns=r.guns.map(x=>ms.find(m=>m.id===x.id)).filter(m=>!m.peripheral&&lookup[m.combinedId]).slice(0,3).map(m=>{
 const [solo,link]=m.ranks||lookup[m.combinedId]
 return m.unitName+' #'+solo+(linked.has(m.id)&&link?' / #'+link+' linked':'')
 })
 const vision=[['Disco Baller',/disco ?baller/i],['Smoke',/Smoke Grenades?\b(?! Launcher)/i],['Smoke launcher',/Smoke Grenade Launcher/i],['Eclipse',/Eclipse Grenade/i],['White Noise',/White Noise|Hacking Device Plus/i],['Mirrorball',/Mirrorball|SymbioBomb/i]].flatMap(([label,re])=>{
 const matches=ms.filter(m=>m.has(re))
 return matches.length?[label+' · '+matches.map(m=>m.unitName+' #'+m.id).join(', ')]:[]
 })
 const superior=ms.filter(m=>m.has(/Forward Deployment|Strategic Deployment|Parachutist|Combat Jump|Hidden Deployment|Impersonation/i)).map(m=>m.unitName+' #'+m.id)
 const {run,pool}=scenario(army,best)
 const risk=pool.map(m=>[m.unitName+' #'+m.id,run([m.id]).delta]).sort((a,b)=>b[1]-a[1]).slice(0,4)
 const fit=plans.map(p=>[p[1],Math.max(...options.map(o=>score(p,features(o.ms,scenario(army,o).run([]),p[0]))))]).sort((a,b)=>b[1]-a[1])
 const plan=decoded.combatGroups.length===2&&!ms.some(m=>m.peripheral||jump(m))?regroup(ms,r.teams):null
 const summary=['**Capability** '+fmt(r.total)+'/100 · LLR 7.2',guns.length?'**Gunfighters** '+guns.join(' · '):'','**Vision Control** '+(vision.join(' · ')||'None'),'**Superior Deployment** '+(superior.join(', ')||'None')].filter(Boolean)
 const views={
 capability:['Capability',labels.map((l,i)=>l+'  '+r.scores[i]+'/'+[20,15,20,20,10,5,5,5][i]).join('\n')+'\n\nMost costly single losses in this opening\n'+risk.map(([n,v])=>n+'  '+fmt(v)+' points lost').join('\n')+'\n\nArmy '+base.version+' · '+benchmark+' · '+stamp.slice(0,10)+'\nRank among '+total+' benchmark states. Linked ranks require the displayed team. Capability is a checklist score.'],
 teams:['Teams & orders',(r.teams.map(t=>t.type+' L'+t.level+' · '+t.ids.map(id=>ms.find(m=>m.id===id)?.unitName+' #'+id).join(', ')).join('\n')||'No team selected')+'\nRegular orders by group  '+r.counts.join(' / ')+' · effective '+fmt(r.effective)+'\nActive ancillary controllers  '+(best.active.join(', ')||'none')+'\n'+(plan?'Proposed group 1 for order balance  '+plan.group1.map(id=>'#'+id).join(', ')+'\nRemaining models in group 2. Keep Fireteams together.':'Submitted groups retained.')+'\nModeled opening only. Check current Army eligibility.'],
 missions:['Mission fit',fit.map(([n,v])=>fmt(v)+'  '+n).join('\n')+'\n\nBest ancillary choice per mission. Board geometry and opponent play are outside this estimate.'],
 control:['Vision & deployment','Vision control\n'+(vision.join('\n')||'None')+'\n\nSuperior deployment\n'+(superior.join('\n')||'None')+'\n\nSpecialists\n'+names(ms.filter(m=>m.specialist))]
 }
 return {...compact,summary,views:Object.fromEntries(Object.entries(views).map(([k,[label,content]])=>[k,{label,payload:{content:content.slice(0,1990)}}]))}
}
