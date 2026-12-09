import {workerData} from 'node:worker_threads'
import {readArtifact} from '../../scripts/benchmark-artifacts.mjs'
import {loadGunfighterBenchmarkCatalog} from '../gunfighter-catalog-store.mjs'
import {loadAroBenchmarkCatalog} from '../aro-catalog-store.mjs'
import {rateSubmittedTeamOps} from '../team-ops-ratings.mjs'
import {teamOpsAttributes,teamOpsUpgradeLabels} from '../team-ops-upgrades.mjs'

let sources
export async function upgrade(decoded,member,base){
 const attrs=teamOpsAttributes(member.modifiers)
 if(!attrs.length||attrs.length>16)throw Error('custom')
 sources??=workerData?.details?.frozen?Promise.all(['benchmark-official-source','gunfighter-benchmark-catalog','aro-benchmark-catalog'].map(name=>readArtifact(new URL('./frozen/'+name+'.json.gz.b64',import.meta.url).pathname))):Promise.all([readArtifact(new URL('../../data/infinity-army/benchmark-official-source.json.gz.b64',import.meta.url).pathname),loadGunfighterBenchmarkCatalog(),loadAroBenchmarkCatalog()])
 const [{metadata,payloads},gunfighterCatalog,aroCatalog]=await sources
 const payload=payloads.find(p=>p.url.endsWith('/'+decoded.sectorialId))
 const profile={...member,profileId:1}
 const m=structuredClone(base)
 await rateSubmittedTeamOps({decoded,profiles:[profile],metadata,payload,gunfighterCatalog,aroCatalog,onCombat:(gun,aro)=>{
  for(const [k,cat] of Object.entries({gun,aro})){
   const states=cat.entries[0].result.states
   m[k]=['normal','fireteam'].map(id=>states.find(x=>x.id===id)?.percentile??null)
   if(!Number.isFinite(m[k][0]))throw Error('custom')
   m[k==='gun'?'ranks':'aroRanks']=m[k].map((v,i)=>v==null?null:1+(k==='gun'?gunfighterCatalog:aroCatalog).entries.reduce((n,e)=>n+e.result.states.filter(s=>s.rating>states.find(x=>x.id===(i?'fireteam':'normal')).rating).length,0))
  }
 }})
 const labels=teamOpsUpgradeLabels(member.modifiers,metadata,payload)
 for(const [i,a] of attrs.entries()){
  if(a.type==='stat'){
   if(a.stat==='move0')m.fast=a.q>10
   else if(Number.isFinite(m[a.stat]))m[a.stat]+=a.q
  }else if(a.type==='weapon')m.weapons.push({name:labels[i]})
  else if(a.type==='skill')m.skills.push(labels[i])
  else{
   m.equipment.push(labels[i])
   for(const p of metadata.hack||[])if(p.devices?.includes(Number(a.id))&&!m.hackingPrograms.includes(p.name))m.hackingPrograms.push(p.name)
  }
 }
 return m
}
