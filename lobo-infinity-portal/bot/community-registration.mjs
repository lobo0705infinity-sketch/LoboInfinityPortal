import {ratingKey} from '../shared/portal-elo.mjs'

export const communityKey = value => ratingKey(value).replace(/\s+/g,' ')
export function validateCommunitySignup(id, input) {
  const raw=typeof input?.player==='string'?input.player:''
  const player=raw.normalize('NFKC').trim().replace(/\s+/g,' ')
  const code=typeof input?.code==='string'?input.code.trim().toUpperCase():''
  if(!/^\d{17,20}$/.test(id||'') || !player || player.length>80 || /^[=+@-]/.test(player)
    || /[\u0000-\u001f\u007f]/.test(raw) || ['__proto__','constructor','prototype'].includes(communityKey(player))
    || (!/^[A-Z0-9-]{3,24}$/.test(code)||!/[0-9]/.test(code))) return null
  return {id,player,code}
}

export async function requestCommunityRegistration({id,player,code,existingSnapshot=false},{apiUrl=process.env.LIST_EXCHANGE_API_URL||process.env.VITE_API_URL,workerToken=process.env.ARMY_INTELLIGENCE_WORKER_TOKEN,fetchObject=fetch}={}) {
  if(!apiUrl||!workerToken)throw Error('Registration backend is unavailable.')
  const url=new URL(apiUrl)
  if(url.protocol!=='https:'||url.hostname!=='script.google.com'||!url.pathname.startsWith('/macros/s/'))throw Error('Registration backend is unavailable.')
  const response=await fetchObject(url,{method:'POST',redirect:'follow',signal:AbortSignal.timeout(40000),body:new URLSearchParams({
    action:'joinPortalCommunity',workerToken,discordId:id,player,code,existingSnapshot:String(existingSnapshot)
  })})
  const result=await response.json()
  if(!response.ok||result.success!==true)throw Error('Registration backend is unavailable.')
  if(result.status==='review')return {status:'review'}
  if(result.status!=='registered'||communityKey(result.player)!==communityKey(player))throw Error('Registration backend is unavailable.')
  return {status:'registered',player:result.player}
}

export function communityConflict({id,player,links,registrations}) {
  const key=communityKey(player)
  // Already confirmed names are never transferable. An ID may not own two
  // profiles. Meta-only links do not give a user ownership of any profile.
  const confirmed=[...Object.entries(links||{}).filter(([,v])=>v?.userId).map(([name,v])=>({name,id:v.userId})),
    ...(registrations||[]).map(v=>({name:v.playerName||v.name,id:v.userId}))]
  if(confirmed.some(v=>v.id===id&&communityKey(v.name)!==key||communityKey(v.name)===key&&v.id!==id))return true
  return false
}
