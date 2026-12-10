// One authoritative capture for costs, exact member identities, equipment, charts and ratings.
import {createHash} from 'node:crypto'
import {LIVE_ROSTER_UNIT_SLUGS} from '../bot/official-army-rosters.mjs'
import {readArtifact} from './benchmark-artifacts.mjs'
import {writeFile} from 'node:fs/promises'
import {gzipSync} from 'node:zlib'
import assert from 'node:assert/strict'
import {weaponChartFromArmyMetadata} from '../bot/infinity-weapon-chart.mjs'
const [source,gun,aro,cc]=await Promise.all(['benchmark-official-source','gunfighter-benchmark-catalog','aro-benchmark-catalog','close-combat-benchmark'].map(k=>readArtifact('data/infinity-army/'+k+'.json.gz.b64')))
const {metadata,payloads}=source
assert.equal(gun.source.captureFingerprint,createHash('sha256').update(JSON.stringify(source)).digest('hex'))
assert.equal(gun.source.captureFingerprint,aro.source.captureFingerprint)
assert.equal(gun.source.captureFingerprint,cc.source.captureFingerprint)
const index=c=>new Map(c.entries.map(e=>[e.key,e.result.states]))
const gs=index(gun),as=index(aro),cs=new Map(cc.entries.flatMap(e=>e.aliases.map(a=>[a.key,e.percentile])))
// Score package-only members against the published cohort without adding
// duplicate standalone choices or changing anyone else's percentile.
import {buildOfficialCombatSource} from '../bot/official-combat-source.mjs'
import {buildStandardGunfighterDefenders} from '../bot/gunfighter-standard-benchmark.mjs'
import {evaluateGunfighterProfile,evaluateAroProfile} from '../bot/gunfighter-rating.mjs'
import {compactResult as compactGun,combatProfileSignature} from '../bot/gunfighter-benchmark-catalog.mjs'
import {compactResult as compactAro,combatSignature} from '../bot/aro-benchmark-catalog.mjs'
import {isInLiveArmyRoster} from '../bot/official-army-rosters.mjs'
const original=buildOfficialCombatSource(source)
const expanded=structuredClone(source)
for(const p of expanded.payloads)for(const u of p.units){
 for(const choice of u.options||[])if(!choice.disabled)for(const ref of choice.includes||[]){
  const option=u.profileGroups.find(g=>g.id===ref.group)?.options.find(o=>o.id===ref.option)
  if(option)option.disabled=false
 }
}
const byId=new Map(original.profiles.map(p=>[p.id,p]))
const defenders=buildStandardGunfighterDefenders(original.weaponChart,[],{canonicalProfiles:original.profiles})
const attackers=aro.benchmarkAttackers.map(a=>({...a,profile:byId.get(a.key)}))
function packageRater(index,signature,evaluate){
 const cache=new Map(original.profiles.map(p=>[signature(p),index.get(p.id)]))
 const values=[...cache.values()].flat().map(s=>s.rating)
 return p=>{
  const key=signature(p)
  if(!cache.has(key)){
   const states=evaluate(p).states
   for(const s of states)s.percentile=Math.round(10000*values.filter(v=>v<=s.rating).length/values.length)/100
   cache.set(key,states)
  }
  index.set(p.id,cache.get(key))
 }
}
const addGun=packageRater(gs,combatProfileSignature,p=>compactGun(evaluateGunfighterProfile(p,defenders,{surpriseAttack:false})))
const addAro=packageRater(as,p=>combatSignature(p,null),p=>compactAro(evaluateAroProfile(p,attackers)))
for(const p of buildOfficialCombatSource(expanded).profiles)if(!byId.has(p.id)){
 addGun(p)
 addAro(p)
}
const ranks=gun.entries.flatMap(e=>e.result.states.map(s=>s.rating)).sort((a,b)=>b-a)
const lookup=Object.fromEntries([...gs].map(([k,states])=>[k,['normal','fireteam'].map(id=>{
 const state=states.find(x=>x.id===id)
 return state?1+ranks.filter(r=>r>state.rating).length:null
})]))
const db={},includes={},found=new Set()
const labels=(...arrays)=>new Map(arrays.flatMap(a=>(a||[]).map(x=>[x.id,x.name?.trim()])))
const values=(refs,names,extras)=>[...new Set(refs.map(r=>[names.get(r.id),...(r.extra||[]).map(id=>extras.get(id))].filter(Boolean).join(' ')).filter(Boolean))]
const score=states=>['normal','fireteam'].map(id=>states?.find(x=>x.id===id)?.percentile??null)
for(const p of payloads){
 const id=Number(p.url.split('/').at(-1)),name=metadata.factions.find(x=>x.id===id).name
 const models=[],bundles={},components=new Map()
 const skills=labels(metadata.skills,p.filters.skills),equip=labels(metadata.equips,p.filters.equip),weapons=labels(metadata.weapons,p.filters.weapons),extras=labels(p.filters.extras)
 for(const u of p.units){
  for(const o of u.options||[])if(isInLiveArmyRoster(id,u.slug,u)&&!o.disabled&&o.includes?.length)bundles[u.id+'.0.'+o.id]=o.includes.flatMap(x=>Array(x.q||1).fill([u.id,x.group,x.option].join('.')))
  for(const g of u.profileGroups)for(const o of g.options){
   const base=g.profiles[0],key=[u.id,g.id,o.id].join('.'),combinedId=id+':'+key.replaceAll('.',':')+':'+base.id
   for(const profile of g.profiles)found.add([id,u.id,g.id,o.id,profile.id].join(':'))
   const refs=k=>[...(base[k]||[]),...(o[k]||[])]
   const equipment=values(refs('equip'),equip,extras)
   const model={armyChars:(base.chars||[]).map(Number),ava:base.ava,ph:base.ph,cube:!!base.chars?.some(c=>c===1||c===20),key,combinedId,slug:u.slug,unitName:o.name?.trim()||base.name,
    points:Number(o.points),swc:parseFloat(o.swc)||0,orders:(o.orders||[]).map(x=>x.type),troopClassification:g.category??null,troopType:base.type,
    cc:base.cc,wip:base.wip,arm:base.arm,w:base.w,skills:values(refs('skills'),skills,extras),equipment,
    weapons:values(refs('weapons'),weapons,extras).map(name=>({name})),vita:!base.str,structure:!!base.str,
    hackingPrograms:metadata.hack.filter(x=>refs('equip').some(r=>x.devices?.includes(r.id))).map(x=>x.name.replaceAll('\u00a0',' ')),
    gun:score(gs.get(combinedId)),aro:score(as.get(combinedId)),melee:cs.get(combinedId)??null,fast:base.move?.[0]>10,bundled:!!o.disabled}
   components.set(key,{model,base,o})
   if(gs.has(combinedId)||o.disabled)models.push(model)
  }
 }
 for(const {model:m,o} of components.values()){
  if(!o.includes?.length)continue
  const parts=[]
  for(const ref of o.includes){
   const child=components.get([m.key.split('.')[0],ref.group,ref.option].join('.'))
   if(!child)continue
   const {model,base}=child
   const kind=model.skills.find(s=>s.startsWith('Peripheral '))||'Operator'
   for(let i=0;i<(ref.q||1);i++)parts.push({...model,kind,unitName:base.name,move:base.move,orders:[]})
  }
  if(parts.length)includes[m.combinedId.split(':').slice(0,4).join(':')]=parts
 }
 if(LIVE_ROSTER_UNIT_SLUGS.has(Number(id))&&models.length)db[id]={name,chart:p.fireteamChart||{spec:{},teams:[]},models,version:p.version,bundles}
}
for(const id of LIVE_ROSTER_UNIT_SLUGS.keys())assert.ok(db[id],String(id))
for(const k of gs.keys())assert.ok(found.has(k)&&as.has(k),k)
for(const d of Object.values(db))for(const key of Object.values(d.bundles).flat()){
 const m=d.models.find(x=>x.key===key)
 assert.ok(m&&Number.isFinite(m.gun[0])&&Number.isFinite(m.aro[0]),d.name+" "+key)
}
const catalog={db,lookup,total:ranks.length,benchmark:gun.benchmarkVersion,stamp:gun.generatedAt}
await Promise.all([writeFile('bot/llr/catalog.b64',gzipSync(JSON.stringify(catalog),{level:9}).toString('base64')),writeFile('bot/llr/includes.json',JSON.stringify(includes)),writeFile('bot/llr/ranges.json',JSON.stringify(weaponChartFromArmyMetadata(metadata)))])
console.log('LLR',Object.keys(db).length,'rosters',Object.keys(includes).length,'packages',gs.size,'identities')
