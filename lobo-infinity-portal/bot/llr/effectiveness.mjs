import {workerData} from 'node:worker_threads'
import {readFileSync} from 'node:fs'
import {STANDARD_RANGE_BANDS} from '../gunfighter-rating.mjs'

const rows=workerData?.details?.frozen ? JSON.parse(readFileSync(new URL('../../data/infinity-army/benchmark-weapon-chart-v8.json',import.meta.url))).rows : JSON.parse(readFileSync(new URL('./ranges.json',import.meta.url)))
const normalize=s=>s.toLowerCase().trim().replace(/^hmg\b/,'heavy machine gun')
const chart=rows.filter(w=>w.ranges?.length && w.damage!=null && !/smoke|eclipse|disco baller/i.test(w.name))
const cache=new Map()
function modes(name){
 const key=normalize(name)
 if(!cache.has(key)){
  const matches=chart.filter(w=>key===normalize(w.name)||key.startsWith(normalize(w.name)+' '))
  const longest=Math.max(...matches.map(w=>w.name.length))
  cache.set(key,matches.filter(w=>w.name.length===longest))
 }
 return cache.get(key)
}
const max=a=>Math.max(0,...a),mean=a=>a.reduce((s,x)=>s+x,0)/Math.max(1,a.length)
const cap=x=>Math.max(0,Math.min(1,x))
const weighted=(a,w)=>a.reduce((s,x,i)=>s+x*w[i],0)/100
const defensive=[5,10,20,35,30],moving=[15,25,30,20,10],close=[30,35,25,10,0]
const standard=[25,20,15,15,10,10,5]
// Power, coverage, useful improvement, command safety, synergy, resilience, orders.
const roles={
 'Defensive':[defensive,[25,25,15,15,5,10,5]],
 'Offensive':[moving,standard],
 'Assault':[close,[30,20,15,10,10,10,5]],
 'Specialist':[moving,[15,15,10,15,20,10,15]],
 'Support':[moving,[10,10,10,20,25,10,15]],
 'Complementary':[moving,[20,20,10,10,20,10,10]]
}
const readings=new WeakMap()
export function reach(m){
 if(readings.has(m))return readings.get(m)
 const weapons=m.weapons.flatMap(w=>modes(w.name))
 const bands=STANDARD_RANGE_BANDS.slice(0,6).map(b=>max(weapons.map(w=>{
  const mod=w.ranges.find(r=>r.min<=b.min&&r.max>=b.max)?.modifier
  if(mod==null)return 0
  const adjusted=mod<0&&m.has(/X[- ]Visor/i)?Math.min(0,mod+3):mod
  const limited=w.traits?.some(x=>/disposable/i.test(x))
  return cap((adjusted+6)/9)*(limited?.4:1)
 })))
 const result=[...bands.slice(0,4),mean(bands.slice(4))]
 readings.set(m,result)
 return result
}
// The catalog has solo and +1 SD percentiles only. Approximate the
// marginal +1 BS as one d20 face on the 100-point scale, capped at 100.
// Never award this adjustment to templates, technical weapons or smoke alone.
const bsWeapons=new WeakMap()
export function linkedRating(m,key,level){
 const [solo,linked]=m[key]
 if(!(level>=2)||linked==null)return solo
 if(level<4||workerData?.details?.frozen)return linked
 if(!bsWeapons.has(m))bsWeapons.set(m,m.weapons.some(w=>modes(w.name).some(r=>
  r.attackAttribute==='bs'&&r.attackType==='bs-attack'&&!r.nonLethal)))
 return bsWeapons.get(m)?Math.min(100,linked+5):linked
}

export function assessTeam(t,ms){
 const a=ms.filter(m=>t.ids.includes(m.id)),lt=a.find(m=>m.lt)
 const coc=ms.filter(m=>m.has(/Chain of Command/i)&&!m.lt)
 const backup=coc.some(m=>!t.ids.includes(m.id)),together=lt&&coc.some(m=>t.ids.includes(m.id))
 const fragile=lt&&lt.dur<.45
 const ranges=a.map(reach),coverage=mappedMax(ranges),long=coverage[3]>=.9
 const has=re=>a.some(m=>m.has(re))
 const combo=[
  has(/Multispectral Visor/i)&&a.some(m=>m.vision.some(x=>x.startsWith('Smoke'))),
  has(/Engineer/)&&a.some(m=>m.troopType===4||m.has(/Remote Presence/)),
  has(/Doctor|Paramedic/)&&a.some(m=>!m.has(/Doctor|Paramedic|Remote Presence/)&&m.troopType!==4),
  has(/\bNCO\b/)&&ms.some(m=>m.lt&&!m.has(/Strategos/)),
  a.some(m=>m.specialist&&a.some(x=>x!==m&&x.gun[0]>=65)),
  ranges.some((r,i)=>r[3]>.8&&ranges.some((v,j)=>i!==j&&v[0]>.8))
 ]
 const utility=a.filter(m=>m.specialist||m.vision.length||m.has(/\bNCO\b|Repeater/)).length
 const mixed=a.some(m=>m.fast)&&a.some(m=>!m.fast)
 // Repeated members contributing to the team's composition bonus supply
 // useful support. Penalize only redundant profiles outside that group.
 const redundant=t.level>=4&&!workerData?.details?.frozen
  ?a.filter(m=>!t.members.find(x=>x.id===m.id)?.tags.some(tag=>t.members.filter(x=>x.tags.includes(tag)).length>=4))
  :a
 const duplicate=redundant.length-new Set(redundant.map(m=>m.key)).size
 const synergy=cap(.25+.22*combo.filter(Boolean).length+.12*utility-.12*duplicate)
 const readiness=cap(.5*mean(a.map(m=>m.dur))+.25*a.filter(m=>Math.max(m.gun[0],m.aro[0])>=60).length)
 const efficiency=cap(mean(a.map(m=>Number(m.reg||t.converted.includes(m.id))))-.15*mixed)
 // Size controls legal membership and bonuses, never the roles tested.
 const specialists=a.filter(m=>m.specialist)
 const title={CORE:'Core',HARIS:'Haris',DUO:'Duo'}[t.type]??t.type
 const results=Object.keys(roles).map(role=>{
  const [bands,weights]=roles[role],def=role==='Defensive',support=role==='Support'
  const key=def?'aro':'gun'
  const movingRisk=def||support?.08:.55
  const security=lt?cap(1-(1-lt.dur)*(movingRisk+(long?0:.27))+(backup?.23:0)):1
  const fire=max(a.map((m,i)=>linkedRating(m,key,t.level)/100*weighted(ranges[i],bands)))
  const benefit=t.level<2?synergy:max(a.map((m,i)=>cap((linkedRating(m,key,t.level)-m[key][0])/20)*weighted(ranges[i],bands)))
  const values=[fire,weighted(coverage,bands),benefit,security,synergy,readiness,efficiency]
  // No objective runner means no specialist role, even with excellent guns.
  // Similarly, support and complementarity require actual utility or a pairing.
  const fit=role==='Specialist'?cap(specialists.length*.5+max(specialists.map(m=>m.wip||0))/30)
   :support?cap(utility*.5)
   :role==='Complementary'?cap(.45+.28*combo.filter(Boolean).length)
   :1
  const score=Math.round(100*weighted(values,weights)*fit)
  return {role,score,fit,parts:values.map(v=>Math.round(v*100)),weights}
 }).sort((x,y)=>y.score-x.score)
 const notes=[]
 if(!long)notes.push('No sustained long-range gun. Cover 24–32″ elsewhere.')
 if(fragile)notes.push(long?'Fragile Lieutenant can contribute from the back.':'Advancing exposes a fragile Lieutenant.')
 if(together)notes.push('Lieutenant and Chain of Command share risk. Consider separating them.')
 if(lt&&backup)notes.push('Independent Chain of Command.')
 if(mixed)notes.push('Mixed movement speeds.')
 if(duplicate>1)notes.push('Repeated profiles limit flexibility.')
 const labels=['Smoke and MSV','Repair support','Medical support','NCO access','Specialist escort','Complementary ranges']
 if(combo.some(Boolean))notes.push(labels.filter((_,i)=>combo[i]).join(' · '))
 return {...results[0],role:results[0].role+' '+title,
  ratings:Object.fromEntries(results.map(r=>[r.role,r.score])),notes,coverage:coverage.map(v=>Math.round(v*100)),sharedBackup:!!together&&!backup}
}
function mappedMax(rows){return Array.from({length:5},(_,i)=>max(rows.map(r=>r[i])))}
export function explain(t){
 const e=t.effect
 if(!e)return ''
 return e.role+' · '+e.score+'/100'+(e.fit<1?' (role fit ×'+e.fit.toFixed(2)+')':'')+
 '\n'+roleLine(e)+'\nRange coverage 0–8 / 8–16 / 16–24 / 24–32 / 32–48″ · '+e.coverage.join(' / ')+
 '\n'+['Power','Range','Bonus','Command','Synergy','Resilience','Orders'].map((x,i)=>x+' '+e.parts[i]+' ('+e.weights[i]+'%)').join(' · ')+
 '\n'+e.notes.join(' ')
}

export function roleLine(effect){
 return Object.entries(effect.ratings).map(([k,v])=>k+' '+v).join(' · ')
}
