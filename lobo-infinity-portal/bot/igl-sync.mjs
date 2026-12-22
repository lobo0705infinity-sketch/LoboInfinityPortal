import { readFile, writeFile, rename, unlink } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'

export const IGL_EVENT='61fd4ac6-654d-45d5-b66d-2a1d6655df21'
export const MAX_SNAPSHOT_AGE_MS=30*60*1000
const statuses=new Set(['registration','running','finished','cancelled'])
const idOk=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,64}$/.test(v)
const nameOk=v=>typeof v==='string'&&v.length<=80&&v.trim()===v&&v.length>0&&!/[\u0000-\u001f\u007f]/.test(v)
const numberOk=(x,max)=>Number.isInteger(x)&&x>=0&&x<=max
const iso=v=>typeof v==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?(?:Z|[+-]\d\d:\d\d)$/.test(v)&&Number.isFinite(Date.parse(v))
const ensure=b=>{if(!b)throw Error('Invalid or incomplete IGL export')}
const unique=x=>new Set(x).size===x.length
/**
 * Explicit schema for an organizer-reviewed public source adapter; not a claimed
 * CorvuSphere endpoint. Do not ingest raw army lists/results or guess identities.
 * The registry comes from verified private identifiers, never fuzzy name matching.
 */
export function normalizeExport(source,registry,now=Date.now()){
  ensure(source?.event===IGL_EVENT&&iso(source.updated)&&iso(source.observedAt)&&Date.parse(source.updated)<=Date.parse(source.observedAt)&&Date.parse(source.observedAt)<=now+300000&&Date.parse(source.observedAt)>=now-MAX_SNAPSHOT_AGE_MS)
  ensure(statuses.has(source.status)&&numberOk(source.currentRound,7))
  ensure(Array.isArray(source.standings)&&source.standings.length>0&&source.standings.length<=10000&&Array.isArray(source.matches))
  ensure(Array.isArray(registry))
  const byId=new Map()
  const standings=source.standings.map(row=>{
    ensure(row&&idOk(row.playerId)&&nameOk(row.player)&&!byId.has(row.playerId))
    ensure(row.rank===null||numberOk(row.rank,99999)&&row.rank>0)
    ensure(numberOk(row.games,7)&&[row.tp,row.op,row.vp].every(x=>numberOk(x,99999)))
    ensure(row.games!==0||row.tp+row.op+row.vp===0)
    const safe={player:row.player,rank:row.rank,games:row.games,tp:row.tp,op:row.op,vp:row.vp}
    byId.set(row.playerId,safe)
    return safe
  })
  ensure(unique(standings.map(r=>r.player.toLowerCase())))
  if(standings.every(r=>r.games===0)){standings.forEach(r=>r.rank=null);standings.sort((a,b)=>a.player.localeCompare(b.player,'en'))}
  const verified=new Map(),discordIds=new Set()
  for(const entry of registry){
    ensure(entry?.verified===true&&idOk(entry.playerId)&&nameOk(entry.player)&&typeof entry.discord==='string'&&/^\d{17,20}$/.test(entry.discord))
    ensure(!verified.has(entry.playerId)&&!discordIds.has(entry.discord))
    verified.set(entry.playerId,entry);discordIds.add(entry.discord)
  }
  ensure(source.status==='running'?source.currentRound>=1:source.matches.every(m=>m.open===false))
  const matches=[],matchIds=new Set(),paired=new Set()
  let missingMappings=0,byes=0
  for(const row of source.matches){
    ensure(row&&idOk(row.id)&&!matchIds.has(row.id)&&numberOk(row.round,7)&&row.round>0&&typeof row.open==='boolean'&&typeof row.bye==='boolean')
    matchIds.add(row.id)
    ensure(Array.isArray(row.playerIds)&&row.playerIds.length===(row.bye?1:2)&&unique(row.playerIds)&&row.playerIds.every(x=>byId.has(x)))
    ensure(iso(row.deadline))
    // Historical or closed matches never authorize reporting; only the current official round.
    if(source.status!=='running'||row.round!==source.currentRound||!row.open||Date.parse(row.deadline)<=now)continue
    for(const id of row.playerIds){ensure(!paired.has(id));paired.add(id)}
    if(row.bye){byes++;continue}
    const sides=row.playerIds.map(id=>{
      const person=byId.get(id),identity=verified.get(id)
      return identity?.player===person.player?{player:person.player,discord:identity.discord}:null
    })
    if(sides.some(x=>!x)){missingMappings++;continue}
    matches.push({id:row.id,round:row.round,open:true,deadline:new Date(row.deadline).toISOString(),sides})
  }
  return {data:{event:IGL_EVENT,updated:new Date(source.updated).toISOString(),syncedAt:new Date(source.observedAt).toISOString(),status:source.status,standings,matches},counts:{players:standings.length,eligibleMatches:matches.length,missingMappings,byes}}
}
/** One writer, atomic replacement, retains last good file on every failure. */
export async function syncReviewedExport(dir,source,registry,{now=Date.now(),io={readFile,writeFile,rename,unlink}}={}){
  const {data,counts}=normalizeExport(source,registry,now)
  const target=join(dir,'igl-2027.json')
  let current
  try{current=JSON.parse(await io.readFile(target,'utf8'))}catch(e){if(e.code!=='ENOENT')throw Error('Existing IGL snapshot unavailable; retained')}
  if(current){
    ensure(current.event===IGL_EVENT&&Number.isFinite(Date.parse(current.updated)))
    const old=Date.parse(current.updated),next=Date.parse(data.updated)
    if(current.syncedAt&&Date.parse(data.syncedAt)<Date.parse(current.syncedAt))throw Error('Stale observation; retained last good snapshot')
    if(next<old)throw Error('Stale IGL export; retained last good snapshot')
    if(next===old){
      const {syncedAt:oldObservation,...oldData}=current
      const {syncedAt:newObservation,...newData}=data
      if(JSON.stringify(newData)!==JSON.stringify(oldData))throw Error('Conflicting same-version IGL export; retained last good snapshot')
      if(Date.parse(newObservation)<=Date.parse(oldObservation))return {...counts,changed:false}
    }
  }
  const temp=target+'.'+randomUUID()+'.tmp'
  try{
    await io.writeFile(temp,JSON.stringify(data)+'\n',{mode:0o600,flag:'wx'})
    await io.rename(temp,target)
  }catch{try{await io.unlink(temp)}catch{};throw Error('IGL snapshot not replaced')}
  return {...counts,changed:true}
}
