import {timingSafeEqual} from 'node:crypto'
import {calculate,project} from './portal-compute.mjs'

import release from '../release/production.json' with { type: 'json' }
const url='https://script.google.com/macros/s/'+release.appsScriptDeploymentId+'/exec'
if(url!==release.appsScriptUrl)throw Error('Production deployment mismatch')
let active=false
const stages=['engine','lists','intel','legacy','standings','players','factions','missions','achievements','finish']
const log=record=>console.info(JSON.stringify({event:'portal_maintenance_v1',...record}))

export async function processJob(job,call) {
  if(job.phase==='publication'){
    // Let the Google cursor advance before each attempt. Never repeat a failed
    // publisher inside this run, and stop after one write.
    for(let i=0;i<7;i++){
      const result=await call('publish')
      if(result.success!==true)throw Error('publication')
      if(result.attempted)return 'published'
    }
    return 'idle'
  }
  const start=await call('start')
  if(start.success!==true)throw Error('start')
  if(!start.required)return 'idle'
  const offset=stages.indexOf(start.next)
  if(offset<0)throw Error('checkpoint')
  for(const step of stages.slice(offset)){
    let r=await call(step,start.generation)
    for(let batch=1;step==='achievements' && r.success===true && r.more===true;batch++){
      if(batch>=32 || !(r.processed>0))throw Error('achievement checkpoint')
      r=await call(step,start.generation)
    }
    if(r.success!==true)throw Error(step)
    if(step==='finish'&&r.cleared!==true)throw Error('pending')
  }
  return 'rebuilt'
}

// Retry only an explicit lock rejection before a step receipt. Never replay
// a timed-out write or a step with an ambiguous transport failure.
export async function withLockRetry(send,pause){
  for(let attempt=0; ;attempt++){
    const result=await send()
    if(result.railJob||result.success!==false||attempt>=3||
        !/lock timeout|timed out waiting for (?:the )?lock|could not acquire (?:the )?lock/i.test(String(result.error||result.message||'')))return result
    await pause([8000,20000,40000][attempt])
  }
}
async function run(job,token){
  const call=async(step,generation='')=>{
    const start=Date.now()
    let ok=false
    try{
      const body=new URLSearchParams({action:'processAutomationQueueBatch',workerToken:token,railStep:step,railJob:job.id,generation:String(generation)})
      const result=await withLockRetry(async()=>{
        const response=await fetch(url,{method:'POST',body,signal:AbortSignal.timeout(380000)})
        if(!response.ok)throw Error('transport')
        return response.json()
      },async delay=>{
        log({id:job.id,step,retryLockMs:delay})
        await new Promise(resolve=>setTimeout(resolve,delay))
      })
      if(result.railJob!==job.id||result.step!==step)throw Error('receipt')
      ok=result.success===true
      if(step==='achievements')log({id:job.id,step,processed:result.processed,more:result.more===true,ok})
      if(step==='publish'||step==='start')log({id:job.id,step,required:result.required===true,attempted:result.attempted===true,ok})
      return result
    }finally{log({id:job.id,step,ok,ms:Date.now()-start})}
  }
  try{
    const status=await processJob(job,call)
    log({id:job.id,status})
  }catch{log({id:job.id,status:'failed'})}
  finally{
    try{await call('release')}catch{log({id:job.id,status:'lease-expiry-required'})}
    active=false
  }
}
export async function serveMaintenance(req,res){
  const reply=(status,payload)=>{res.writeHead(status);res.end(JSON.stringify(payload))}
  const token=process.env.ARMY_INTELLIGENCE_WORKER_TOKEN
  const supplied=Buffer.from(req.headers.authorization||'')
  const expected=Buffer.from('Bearer '+token)
  if(req.method!=='POST'||!token||supplied.length!==expected.length||!timingSafeEqual(supplied,expected))return reply(403,{success:false})
  let raw=''
  req.setEncoding('utf8')
  for await(const chunk of req){
    raw+=chunk
    if(raw.length>10000000)return reply(413,{success:false})
  }
  const job=JSON.parse(raw)
  if(job.phase==='engine')return reply(200,{success:true,...calculate(job.rows,job.event)})
  if(job.phase==='analytics')return reply(200,{success:true,views:project(job.views)})
  if(job.phase==='check')return reply(200,{success:true,version:2,deployment:release.appsScriptDeploymentId})
  if(!['rebuild','publication'].includes(job.phase)||!/^[a-f0-9-]{36}$/.test(job.id))return reply(400,{success:false})
  if(active)return reply(409,{success:false})
  active=true
  reply(202,{success:true,accepted:true,id:job.id})
  void run(job,token)
}
