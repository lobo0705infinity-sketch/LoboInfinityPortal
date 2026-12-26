import {randomBytes} from 'node:crypto'
import {readFile,writeFile,rename,mkdir} from 'node:fs/promises'
import {dirname} from 'node:path'
import {ratingKey} from '../shared/portal-elo.mjs'

const approved = new Map([['lobo','pin:28bb3356-6315-57f8-ad60-28459244f2a6']])
// Player-confirmed public rating aliases, verified against the complete published
// Meta run of 2026-12-21. These are fallback matches, NOT Discord identity links.
// Never override an explicit or ordinary unique name match.
const reportedRatings = new Map([
  // Commissioner confirmed this public rating alias on 2026-12-26.
  [ratingKey('Blitchga'),{name:'Bradford S',id:'pin:9656837a-bd20-50c4-8599-7e25a510556b'}],
  [ratingKey('EihaMagniese'),{name:'Eiha',id:'pin:a4ff46d2-43fb-5562-954d-d908464627f5'}],
  [ratingKey('Sebastian (Ozymandias)'),{name:'Ozymandias',id:'pin:751a3028-2f0e-57ea-97cc-3544b1873c22'}],
  [ratingKey('BigCatDragon'),{name:'BigCatPiranha',id:'pin:5a2e1cef-03bf-514d-8516-d4f27f76239c'}],
  [ratingKey('Vision'),{name:'pronouncedDead',id:'pin:d309e58b-b101-51e6-b8ef-a4deeff54841'}],
  [ratingKey('Snakes / Lucas'),{name:'Snakes',id:'pin:fed6be1a-432f-58d5-8210-3aab5ce73e5e'}],
  [ratingKey('iliketacos'),{name:'tacos',id:'pin:01bbb828-95d0-5b01-8832-10bf568e3047'}],
  [ratingKey('Dr Hareng'),{name:'DrHareng',id:'pin:f3c9b9c3-899b-50e5-9ad8-052fdab2701b'}],
])

// Commissioner-confirmed public profile among duplicate exact Meta names.
// This selection is not an account link, and must never silently switch IDs.
const confirmedAmbiguousRatings = new Map([
  [ratingKey('tau24'),{name:'tau24',id:'pin:0213610d-0fa1-5beb-85d7-f34f57aa6ca8'}],
])

export function matchProfiles(players, meta, links={}) {
  const byName=new Map(), byId=new Map()
  for (const row of meta.rows) {
    const key=ratingKey(row.name)
    if (!key) continue
    if (!byName.has(key)) byName.set(key,[])
    byName.get(key).push(row)
    byId.set(row.person_id,row)
  }
  const pending=players.map(({player,displayName})=>{
    const key=ratingKey(player)
    const id=approved.get(key) || links[key]?.metaId
    const matches=id ? [byId.get(id)].filter(Boolean) : [...new Set([player,displayName].flatMap(n=>byName.get(ratingKey(n))||[]))]
    return {player,key,id,matches}
  })
  // Reserve every explicit ID (even if its Portal account is not in the current
  // snapshot) and every ordinary candidate, including ambiguous candidates.
  // A reported alias cannot steal another person's existing or potential match.
  const reserved=new Set([...approved.values(),...Object.values(links).map(link=>link?.metaId).filter(Boolean),
    ...pending.flatMap(item=>[item.id,...item.matches.map(row=>row.person_id)].filter(Boolean))])
  for(const item of pending){
    const fallback=reportedRatings.get(item.key)
    if(!fallback||item.id||item.matches.length||reserved.has(fallback.id))continue
    if(pending.filter(other=>other.key===item.key).length!==1)continue
    const candidates=byName.get(ratingKey(fallback.name))||[]
    if(candidates.length!==1||candidates[0].person_id!==fallback.id||byId.get(fallback.id)!==candidates[0])continue
    item.matches=[candidates[0]]
    item.id=fallback.id
    reserved.add(fallback.id)
  }
  for(const item of pending){
    const confirmed=confirmedAmbiguousRatings.get(item.key)
    if(!confirmed||item.id)continue
    const candidates=byName.get(ratingKey(confirmed.name))||[]
    const row=byId.get(confirmed.id)
    const uniqueCanonical=item.player===confirmed.name&&pending.filter(other=>other.key===item.key).length===1
    const exactRow=row&&row.name===confirmed.name&&candidates.filter(r=>r.person_id===confirmed.id).length===1&&meta.rows.filter(r=>r.person_id===confirmed.id).length===1
    const collision=approved.has(item.key)||[...approved.values()].includes(confirmed.id)||
      Object.values(links).some(link=>link?.metaId===confirmed.id)||
      pending.some(other=>other!==item&&(other.id===confirmed.id||other.matches.some(r=>r.person_id===confirmed.id)))
    if(!uniqueCanonical||!exactRow||collision||!item.matches.includes(row)||item.matches.some(r=>r.name!==confirmed.name)){
      // Withhold this confirmed mapping rather than drift to the other tau24.
      // Only an explicit link, handled above, can authorize a different ID.
      item.matches=[]
      continue
    }
    if(item.matches.length===1)continue // Ordinary unique confirmed match.
    item.matches=[row]
    item.id=confirmed.id
  }
  const resolved=[], review=[]
  for (const item of pending) {
    const row=item.matches[0]
    const conflicts=pending.some(other=>other!==item && (!item.id || other.id) && other.matches.length===1 && other.matches[0]===row)
    if(item.matches.length!==1 || conflicts) {
      review.push({player:item.player,reason:item.matches.length?'Ambiguous':'No exact match'})
      continue
    }
    resolved.push({player:item.player,rating:Math.round(row.rating),provisional:Boolean(row.provisional)})
  }
  return {resolved,review}
}

// No private data is included in the ratings projection. Keys are short lived,
// one-use and issued only to a verified Discord account in an ephemeral reply.
export function privateProfiles(file,clock=Date.now,initial=process.env.PRIVATE_PROFILE_SEED) {
  // An owner-supplied seed initializes a new volume once. Never overwrite edits.
  async function seed() {
    if(!initial)return
    const entries=JSON.parse(initial)
    if(!Array.isArray(entries)||entries.some(r=>!r.key||ratingKey(r.key)!==r.key||!/^[A-Z0-9-]{3,24}$/.test(r.code)) ||
       new Set(entries.map(r=>r.key)).size!==entries.length||new Set(entries.map(r=>r.code)).size!==entries.length)throw Error('Invalid private profile seed')
    await mkdir(dirname(file),{recursive:true})
    try {await writeFile(file,JSON.stringify(entries),{mode:0o600,flag:'wx'})}
    catch(err){if(err.code!=='EEXIST')throw err}
  }
  async function initialize(){
    await seed()
    const raw=process.env.PRIVATE_IGL_IMPORT_20261221
    if(!raw)return
    const marker=file+'.igl-20261221.done'
    try {await readFile(marker);return} catch(e){if(e.code!=='ENOENT')throw e}
    const {add,hold}=JSON.parse(raw)
    const original=await readFile(file,'utf8')
    const current=JSON.parse(original)
    if(!Array.isArray(current)||!current.length||!Array.isArray(add)||add.length!==14||
      add.some(r=>!r.key||ratingKey(r.key)!==r.key||r.key==='tau24'||!/^[A-Z][0-9]{4}$/.test(r.code))||
      new Set(add.map(r=>r.key)).size!==14||new Set(add.map(r=>r.code)).size!==14)throw Error('Invalid import')
    const rows=current.filter(r=>!(r.key==='tau24'&&r.code===hold))
    let added=0
    for(const {key,code} of add){
      if(rows.some(r=>r.key===key||r.code===code))continue
      rows.push({key,code})
      added++
    }
    try{await writeFile(file+'.pre-igl-20261221',original,{mode:0o600,flag:'wx'})}
    catch(e){if(e.code!=='EEXIST')throw e}
    await writeFile(file+'.igl.tmp',JSON.stringify(rows),{mode:0o600})
    await rename(file+'.igl.tmp',file)
    const saved=JSON.parse(await readFile(file,'utf8'))
    const verified=add.filter(a=>saved.some(r=>r.key===a.key&&r.code===a.code)).length
    const summary={added,verified,conflicts:add.length-verified,heldBlank:!saved.some(r=>r.key==='tau24'),total:saved.length}
    console.log('igl_profile_import_20261221 '+JSON.stringify(summary))
    await writeFile(marker,JSON.stringify(summary),{mode:0o600,flag:'wx'})
  }
  const tickets=new Map(), sessions=new Map()
  let queue=Promise.resolve()
  function grant(map,scope){
    for(const [k,v] of map) if(v.until<=clock()||v.account===scope.account)map.delete(k)
    const token=randomBytes(18).toString('base64url')
    map.set(token,{...scope,until:clock()+300000})
    return token
  }
  function issue(account,owner,links) {
    if(!account)return
    const keys=Object.keys(links).filter(k=>links[k].userId===account)
    if(!owner && keys.length!==1)return
    return grant(tickets,{account,owner,player:keys[0]})
  }
  async function access({player,token,action,code},roster,links,commissioner) {
    const key=ratingKey(player)
    const source=action==='open'?tickets:sessions
    const scope=source.get(token)
    if(!scope||scope.until<=clock()||!key||!roster.some(p=>ratingKey(p.player)===key))return null
    if(scope.owner ? scope.account!==commissioner : (scope.player!==key || links[key]?.userId!==scope.account))return null
    if(action==='open')source.delete(token)
    if(action!=='open'&& (action!=='save'||scope.target!==key))return null
    let records
    try {records=JSON.parse(await readFile(file,'utf8'))} catch(err){if(err.code!=='ENOENT')throw err;records=[]}
    if(!Array.isArray(records))throw Error('Code storage unavailable')
    const record=records.find(r=>r.key===key)
    if(action==='open')return {code:record?.code||'',session:grant(sessions,{...scope,target:key})}
    const normalized=typeof code==='string'?code.trim().toUpperCase():''
    if(!/^[A-Z0-9-]{3,24}$/.test(normalized)||!/[0-9]/.test(normalized))return {error:'Check the player code format.'}
    if(records.some(r=>r.key!==key&&r.code===normalized))return {error:'Unable to link this code. Ask the Commissioner to review it.'}
    if(record)record.code=normalized
    else records.push({key,code:normalized})
    await mkdir(dirname(file),{recursive:true})
    await writeFile(file+'.tmp',JSON.stringify(records),{mode:0o600})
    await rename(file+'.tmp',file)
    sessions.delete(token)
    return {saved:true}
  }
  async function claimNew(player,code,create){
    const key=ratingKey(player)
    // Production requires the existing private ledger. Never silently replace
    // an unreadable ledger, overwrite a code, or reuse another player's code.
    const records=JSON.parse(await readFile(file,'utf8'))
    if(!Array.isArray(records))throw Error('Code storage unavailable')
    if(records.some(r=>r.key!==key&&r.code===code||r.key===key&&r.code!==code))return {status:'review'}
    const result=await create()
    if(result.status!=='registered')return result
    if(!records.some(r=>r.key===key&&r.code===code)){
      records.push({key,code})
      await writeFile(file+'.tmp',JSON.stringify(records),{mode:0o600})
      await rename(file+'.tmp',file)
    }
    return result
  }
  return {issue,initialize,claimNew(...args){
    const result=queue.then(()=>claimNew(...args))
    queue=result.catch(()=>{})
    return result
  },run(...args){
    const result=queue.then(()=>access(...args))
    queue=result.catch(()=>{})
    return result
  }}
}
