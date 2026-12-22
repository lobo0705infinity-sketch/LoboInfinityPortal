export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store')
 const key=process.env.ARMY_INTELLIGENCE_WORKER_TOKEN?.trim()
 if(!key)return res.status(503).json({})
 const editor=req.method==='POST'
 if(!editor&&req.method!=='GET')return res.status(405).json({})
 try{
  if(editor){
   const token=req.headers.authorization?.match(/^Bearer (\S+)$/)?.[1]
   if(!token||!req.headers['content-type']?.startsWith('application/json'))return res.status(403).json({})
   const url=new URL(process.env.VITE_API_URL)
   url.searchParams.set('action','session')
   const auth=await fetch(url,{method:'POST',body:new URLSearchParams({sessionToken:token}),signal:AbortSignal.timeout(12000)})
   const session=await auth.json()
   if(!auth.ok||session.authenticated!==true||session.user?.role!=='Commissioner')return res.status(403).json({})
  }
  const write=editor&&req.body?.action==='save'
  const r=await fetch('https://loboinfinityportal-production.up.railway.app/internal/calendar',{
   method:write?'POST':'GET',headers:{authorization:'Bearer '+key,'x-editor':editor?'1':'0'},
   body:write?JSON.stringify(req.body):undefined,signal:AbortSignal.timeout(8000),redirect:'error'
  })
  res.status(r.status).json(await r.json())
 }catch{res.status(503).json({})}
}
