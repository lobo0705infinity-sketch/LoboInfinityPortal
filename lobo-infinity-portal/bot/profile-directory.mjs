import {randomBytes} from 'node:crypto'
import {readFile,writeFile,rename,mkdir} from 'node:fs/promises'
import {dirname} from 'node:path'
import {ratingKey} from '../shared/portal-elo.mjs'

const approved = new Map([['lobo','pin:28bb3356-6315-57f8-ad60-28459244f2a6']])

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
    return {player,id,matches}
  })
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
  async function initialize() {
    if(!initial)return
    const entries=JSON.parse(initial)
    if(!Array.isArray(entries)||entries.some(r=>!r.key||ratingKey(r.key)!==r.key||!/^[A-Z0-9-]{3,24}$/.test(r.code)) ||
       new Set(entries.map(r=>r.key)).size!==entries.length||new Set(entries.map(r=>r.code)).size!==entries.length)throw Error('Invalid private profile seed')
    await mkdir(dirname(file),{recursive:true})
    try {await writeFile(file,JSON.stringify(entries),{mode:0o600,flag:'wx'})}
    catch(err){if(err.code!=='EEXIST')throw err}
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
  return {issue,initialize,run(...args){
    const result=queue.then(()=>access(...args))
    queue=result.catch(()=>{})
    return result
  }}
}
