import {ratingKey} from '../shared/portal-elo.mjs'

const validId=value=>/^\d{17,20}$/.test(String(value||''))
const keyOf=value=>ratingKey(value).replace(/\s+/g,' ')
// Only canonical Portal names in the published directory and durable confirmed
// Discord links qualify. Display aliases and Meta-only rows are never owners.
export function verifiedPortalIdentities(players, explicitLinks={}, registrationLinks=[]){
  const roster=new Map(), conflicts=new Set(), blockedIds=new Set(), edges=[]
  for(const player of players||[]){
    const name=String(player?.player||'').normalize('NFKC').trim(),key=keyOf(name)
    if(!key)continue
    if(roster.has(key))conflicts.add(key)
    else roster.set(key,{name,key:ratingKey(name)})
  }
  function add(raw,id,source){
    if(!validId(id))return
    id=String(id);const key=keyOf(raw)
    if(!key||!roster.has(key)){blockedIds.add(id);return}
    edges.push({key,id,source})
  }
  for(const [name,link] of Object.entries(explicitLinks||{})){
    // The ratings store is written by the Commissioner-only /ratings link
    // operation. A reported Meta rating without a Discord userId is not a link.
    if(!validId(link?.userId))continue
    if(link.playerName&&keyOf(link.playerName)!==keyOf(name)){
      blockedIds.add(String(link.userId));conflicts.add(keyOf(name));conflicts.add(keyOf(link.playerName));continue
    }
    add(name,link.userId,'explicit')
  }
  for(const link of registrationLinks||[])add(link?.playerName||link?.name,link?.userId,'registration')
  const byKey=new Map(),byId=new Map()
  for(const e of edges){
    if(!byKey.has(e.key))byKey.set(e.key,new Set())
    if(!byId.has(e.id))byId.set(e.id,new Set())
    byKey.get(e.key).add(e.id);byId.get(e.id).add(e.key)
  }
  for(const [key,ids] of byKey)if(ids.size>1)conflicts.add(key)
  for(const [id,keys] of byId)if(keys.size>1)blockedIds.add(id)
  // Propagate a conflict over the whole connected identity component.
  let changed=true
  while(changed){
    changed=false
    for(const {key,id} of edges){
      if(conflicts.has(key)&&!blockedIds.has(id)){blockedIds.add(id);changed=true}
      if(blockedIds.has(id)&&!conflicts.has(key)){conflicts.add(key);changed=true}
    }
  }
  const links=Object.create(null),explicit=Object.create(null),confirmed=[]
  for(const [key,ids] of byKey){
    if(conflicts.has(key)||ids.size!==1)continue
    const id=[...ids][0]
    if(blockedIds.has(id))continue
    const p=roster.get(key)
    links[p.key]={userId:id,playerName:p.name}
    confirmed.push({userId:id,name:p.name,playerName:p.name})
    // Private Corvus Belli code tickets preserve their prior higher threshold:
    // only an explicit Commissioner-confirmed ratings link qualifies.
    if(edges.some(e=>e.key===key&&e.id===id&&e.source==='explicit'))explicit[p.key]=links[p.key]
  }
  return {links,explicit,confirmed,conflictKeys:new Set([...conflicts].map(k=>roster.get(k)?.key||k)),conflictIds:blockedIds}
}
