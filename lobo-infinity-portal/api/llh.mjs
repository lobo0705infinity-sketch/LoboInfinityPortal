import {createHash} from 'node:crypto'
export default async function handler(req,res){
  res.setHeader('cache-control','private, no-store')
  const token=process.env.ARMY_INTELLIGENCE_WORKER_TOKEN?.trim()
  if(req.method!=='POST'||req.headers.origin!=='https://lobo-infinity-portal.vercel.app'||!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))return res.status(403).json({error:'Open Little Helper on the Portal.'})
  const body=JSON.stringify(req.body||{})
  if(Buffer.byteLength(body)>8192)return res.status(413).json({error:'Please shorten the request.'})
  try{
    if(!token)throw Error()
    const ip=String(req.headers['x-vercel-forwarded-for']||req.headers['x-real-ip']||'unknown').split(',')[0]
    const upstream=await fetch('https://loboinfinityportal-production.up.railway.app/internal/llh',{
      method:'POST',body,redirect:'error',signal:AbortSignal.timeout(215000),
      headers:{authorization:'Bearer '+token,'content-type':'application/json',
        'x-helper-client':createHash('sha256').update(ip).digest('hex'),
        cookie:(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('aurora_session_v2='))||''}
    })
    const result=await upstream.json()
    if(!result.error&&!upstream.ok)throw Error()
    return res.status(upstream.status).json(result)
  }catch{return res.status(503).json({error:'Little Helper could not be reached. Try again shortly.'})}
}
