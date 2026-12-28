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

// Read-only comparison against a Commissioner-supplied, independently checked
// roster. Never return the actual account IDs or suggest a replacement owner.
export function auditVerifiedPortalIdentities(players,identities,expected){
  if(!Array.isArray(expected)||expected.length<1||expected.length>50)throw TypeError('Provide 1–50 player/account pairs.')
  if(!identities)throw Error('Profile verification unavailable.')
  const names=new Map(),seenNames=new Set(),seenIds=new Set()
  for(const p of players||[]){
    const name=String(p?.player||'').normalize('NFKC').trim()
    if(!name)continue
    const key=keyOf(name)
    names.set(key,name)
  }
  const results=[]
  for(const pair of expected){
    if(typeof pair?.player!=='string'||typeof pair?.account!=='string'||!validId(pair.account)||pair.player.length>80||/[\u0000-\u001f\u007f]/.test(pair.player))throw TypeError('Every pair needs an exact player name and Discord account ID.')
    const player=pair.player.normalize('NFKC').trim(),key=keyOf(player),id=pair.account
    if(!key||seenNames.has(key)||seenIds.has(id))throw TypeError('Duplicate player or account in the audit input.')
    seenNames.add(key);seenIds.add(id)
    const canonical=names.get(key),rating=canonical&&ratingKey(canonical)
    const linked=rating&&identities.links[rating]
    const owner=identities.confirmed.find(p=>p.userId===id)
    const status=!canonical?'not-in-directory':
      identities.conflictKeys.has(rating)||identities.conflictIds.has(id)?'conflict':
      linked?.userId===id?'verified':
      linked||owner?'different-link':'unlinked'
    results.push({player:canonical||player,status})
  }
  return results
}

// Commissioner-only caller supplies a single already validated audit pair. This
// inspects only the connected ownership component; no private codes, actual
// account IDs, unrelated identities, or automatic recovery actions are returned.
export function explainProfileConflict(players,explicitLinks,registrationLinks,pair){
  const rows=[], names=new Map(), duplicates=new Set()
  const safeName=value=>String(value||'').normalize('NFKC').replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\d{17,20}/g,'[account]').trim().slice(0,80)||'(missing player)'
  for(const p of players||[]){
    const key=keyOf(p?.player)
    if(!key)continue
    if(names.has(key))duplicates.add(key)
    else names.set(key,safeName(p.player))
  }
  const add=(name,id,source,mismatch=false)=>{
    if(!validId(id))return
    const key=keyOf(name)
    rows.push({key,name:names.get(key)||safeName(name),id:String(id),source,missing:!names.has(key),mismatch})
  }
  for(const [name,link] of Object.entries(explicitLinks||{})){
    const mismatch=!!link?.playerName&&keyOf(link.playerName)!==keyOf(name)
    add(name,link?.userId,'Commissioner ratings link',mismatch)
    if(mismatch)add(link.playerName,link.userId,'Commissioner ratings link',true)
  }
  for(const link of registrationLinks||[]){
    const source=link?.registrationSource==='top40'?'Top 40 notification link':link?.registrationSource==='aurora'?'Aurora registration':'Registration link'
    add(link?.playerName||link?.name,link?.userId,source)
  }
  const keys=new Set([keyOf(pair.player)]),ids=new Set([pair.account])
  let changed=true
  while(changed){
    changed=false
    for(const r of rows)if(keys.has(r.key)||ids.has(r.id)){
      if(!keys.has(r.key)){keys.add(r.key);changed=true}
      if(!ids.has(r.id)){ids.add(r.id);changed=true}
    }
  }
  const matching=rows.filter(r=>keys.has(r.key)||ids.has(r.id))
  const details=[]
  for(const key of keys)if(duplicates.has(key))details.push('Duplicate canonical player: '+names.get(key))
  // Assign opaque identifiers only within this response. Never expose IDs,
  // even partial ones, or imply a conflicting claimant is the rightful owner.
  const groups=new Map([[pair.account,'expected Discord account']])
  for(const r of matching)if(!groups.has(r.id))groups.set(r.id,'other account '+groups.size)
  for(const r of matching){
    const description=r.source+': '+r.name+' ('+groups.get(r.id)+(r.missing?'; not in canonical directory':'')+(r.mismatch?'; stored name/key mismatch':'')+')'
    if(!details.includes(description))details.push(description)
  }
  return details.length>12?['Conflict component contains more than 12 unique details. Manual recovery required.']:details.length?details:['No specific conflicting link was found in the current inputs. Recheck before recovery.']
}

export function planAuroraMentionRepair(players,proposedExplicitLinks,registrationLinks,pair){
  if(!validId(pair?.account)||typeof pair?.player!=='string')return null
  const key=keyOf(pair.player),id=pair.account
  const canonical=players.filter(p=>keyOf(p?.player)===key)
  if(canonical.length!==1||canonical[0].player!==pair.player)return null
  const before=verifiedPortalIdentities(players,proposedExplicitLinks,registrationLinks)
  if(before.explicit[ratingKey(pair.player)]?.userId===id)return null
  const matching=registrationLinks.filter(r=>String(r?.userId)===id)
  if(matching.length!==1)return null
  const old=matching[0]
  if(old.registrationSource!=='aurora'||old.playerName||![`<@${id}>`,`<@!${id}>`].includes(old.name))return null
  const fixed=registrationLinks.map(r=>r===old?{...r,name:pair.player}:r)
  const after=verifiedPortalIdentities(players,proposedExplicitLinks,fixed)
  if(after.explicit[ratingKey(pair.player)]?.userId!==id)return null
  const other=entries=>JSON.stringify(entries.filter(p=>p.userId!==id&&keyOf(p.playerName)!==key).sort((a,b)=>a.userId.localeCompare(b.userId)))
  if(other(before.confirmed)!==other(after.confirmed))return null
  return {userId:id,expectedName:old.name,name:pair.player}
}
