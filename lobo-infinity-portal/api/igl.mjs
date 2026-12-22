import {createHash} from 'node:crypto'
// Strict outward response allowlist independent of the worker implementation.
const safeErrors=new Set(['Unavailable','Request too large','Sign in with a verified player account.','No verified pairing available.','Pairing changed. Contact the organizer.','Reporting closed or pairing changed. Refresh your match.','Choose a future time within the round.','Check the latest proposal.','Enter both results.','Check both lists, factions and whole-number scores.','Unknown action.','IGL is temporarily unavailable.','IGL pairings are not verified as current. Check CorvuSphere.'])
const safeWarning='Saved. Discord delivery failed. Please contact your opponent.'
const short=s=>typeof s==='string'&&s.length>0&&s.length<=80
const count=n=>Number.isInteger(n)&&n>=0&&n<=99999
const stamp=s=>typeof s==='string'&&Number.isFinite(Date.parse(s))
export function projectResponse(result,action){
  if(!result||typeof result!=='object')throw Error()
  if(result.closed===true)return {closed:true}
  if(result.error)return {error:safeErrors.has(result.error)?result.error:'IGL is temporarily unavailable.'}
  if(action==='standings'){
    if(!stamp(result.updated)||!Array.isArray(result.standings))throw Error()
    return {updated:new Date(result.updated).toISOString(),standings:result.standings.map(r=>{
      if(!short(r.player)||!(r.rank===null||count(r.rank)&&r.rank>0)||![r.games,r.tp,r.op,r.vp].every(count))throw Error()
      const {player,rank,games,tp,op,vp}=r
      return {player,rank,games,tp,op,vp}
    })}
  }
  if(!['match','schedule','accept','report'].includes(action)||!short(result.id)||!short(result.opponent)||!count(result.round)||result.round<1||result.round>7||
    ![result.confirmed,result.canAccept,result.reported].every(x=>typeof x==='boolean')||result.when!==undefined&&!stamp(result.when))throw Error()
  const {id,round,opponent,confirmed,canAccept,reported,when}=result
  return {id,round,opponent,confirmed,canAccept,reported,...(when?{when:new Date(when).toISOString()}:{}),...(result.warning===safeWarning?{warning:safeWarning}:{})}
}
export default async function handler(req,res){
  res.setHeader('cache-control','private, no-store')
  const token=process.env.ARMY_INTELLIGENCE_WORKER_TOKEN?.trim()
  if(req.method!=='POST'||req.headers.origin!=='https://lobo-infinity-portal.vercel.app'||!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))return res.status(403).json({error:'Open IGL on the Portal.'})
  const body=JSON.stringify(req.body||{})
  if(Buffer.byteLength(body)>16384)return res.status(413).json({error:'Please shorten the request.'})
  try{
    if(!token)throw Error()
    const ip=String(req.headers['x-vercel-forwarded-for']||req.headers['x-real-ip']||'unknown').split(',')[0]
    const upstream=await fetch('https://loboinfinityportal-production.up.railway.app/internal/igl',{
      method:'POST',body,redirect:'error',signal:AbortSignal.timeout(10000),
      headers:{authorization:'Bearer '+token,'content-type':'application/json',
        'x-helper-client':createHash('sha256').update(ip).digest('hex'),
        cookie:(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('aurora_session_v2='))||''}
    })
    const result=await upstream.json()
    if(!result.error&&!upstream.ok)throw Error()
    return res.status(upstream.status).json(projectResponse(result,req.body?.action))
  }catch{return res.status(503).json({error:'IGL could not be reached. Try again shortly.'})}
}
