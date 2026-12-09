// Identical publications deliberately retain the original immutable pointer.
// Only trust an authenticated refresh receipt tied to that exact generation.
export function snapshotMonitor({apiUrl=process.env.LIST_EXCHANGE_API_URL||process.env.VITE_API_URL,workerToken=process.env.ARMY_INTELLIGENCE_WORKER_TOKEN,fetchObject=fetch,logger=console}={}){
 let receipt,last=-Infinity,running
 return (snapshot,now)=>{
  const source=Date.parse(snapshot.sourceCutoff)
  const verified=receipt?.id===snapshot.snapshotId?Math.max(source,receipt.time):source
  const stale=!Number.isFinite(verified)||verified>now||now-verified>86400000
  if(stale&&apiUrl&&workerToken&&!running&&now-last>=6*3600000){
   last=now
   running=(async()=>{
    const response=await fetchObject(apiUrl,{method:'POST',redirect:'follow',signal:AbortSignal.timeout(330000),
     body:new URLSearchParams({action:'refreshArmyIntelligence',workerToken,snapshots:'[]',publishPublicSnapshot:'true'})})
    const data=await response.json(),p=data.publication
    if(!response.ok||data.success!==true||p?.success!==true||p.current?.snapshotId!==snapshot.snapshotId&&p.unchanged===true){
     logger.warn?.('Portal refresh failed at '+(['build','publication'].includes(p?.stage)?p.stage:'verification'))
     return
    }
    if(p.unchanged===true&&p.current.sourceCutoff===snapshot.sourceCutoff)receipt={id:snapshot.snapshotId,time:Date.parse(p.sourceCutoff)}
    logger.info?.('Portal refresh completed, unchanged='+Boolean(p.unchanged))
   })().catch(()=>logger.warn?.('Portal refresh unavailable')).finally(()=>{running=null})
  }
  return {stale,cutoff:receipt?.id===snapshot.snapshotId&&Number.isFinite(verified)?new Date(verified).toISOString():snapshot.sourceCutoff}
 }
}
