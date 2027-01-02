import { AsyncLocalStorage } from 'node:async_hooks'
import { mkdir,readFile,writeFile,rename,unlink } from 'node:fs/promises'
import { createHash,randomUUID } from 'node:crypto'
import { join } from 'node:path'

const endpoint='https://raw.githubusercontent.com/lobo0705infinity-sketch/LoboInfinityPortal/llh-live-rulings/lobo-infinity-portal/data/infinity-rules/live-approved.json'
const sources=new Set(['infinity-rules-n5.3','infinity-faq-n5-v0.1','its-season-18'])
const max=2*1024*1024
const hash=s=>createHash('sha256').update(s).digest('hex')
export const keyOf=s=>s.normalize('NFC').trim().toLowerCase().replace(/\s+/g,' ').replace(/\s*[\u003f.]+$/,'').trim()
function requireValid(ok,code){if(!ok)throw Error(code)}
const clean=(v,n)=>typeof v==='string'&&v.trim().length>0&&v.length<=n&&!/[\x00-\x08\x0b-\x1f]|@everyone|@here|<@/i.test(v)
export function compileFeed(doc,previous=[],base=[]){
  requireValid(doc?.schema===1 && Array.isArray(doc.events) && doc.events.length<=5000,'schema')
  requireValid(previous.length<=doc.events.length && previous.every((e,i)=>JSON.stringify(e)===JSON.stringify(doc.events[i])),'history')
  const byId=new Map(), byQuestion=new Map(), bundled=new Map()
  for(const b of base){
    const k=keyOf(b.matchedQuestion)
    if(!bundled.has(k))bundled.set(k,new Set())
    bundled.get(k).add(b.familyId||b.id)
  }
  for(const [i,e] of doc.events.entries()){
    requireValid(e?.revision===i+1 && typeof e.id==='string' && /^live-[a-z0-9-]{2,80}$/.test(e.id),'revision')
    const prior=byId.get(e.id)
    requireValid((e.previous??0)===(prior?.revision??0),'predecessor')
    if(e.action==='withdraw'){
      requireValid(prior && !prior.withdrawn,'withdraw')
      for(const q of prior.keys)byQuestion.delete(q)
      byId.set(e.id,{revision:e.revision,withdrawn:true,keys:[]})
      continue
    }
    requireValid(e.action==='approve' && e.rules==='5.3' && ['CORE','ITS18'].includes(e.scope),'scope')
    requireValid(Array.isArray(e.questions)&&e.questions.length>0&&e.questions.length<=100&&e.questions.every(q=>clean(q,1000)&&keyOf(q).length>3),'questions')
    const keys=e.questions.map(keyOf)
    requireValid(new Set(keys).size===keys.length && (!prior || prior.keys.every(k=>keys.includes(k))),'lost-alias')
    requireValid(!prior?.scope||prior.scope===e.scope,'scope-change')
    requireValid(clean(e.answer,1800)&&['YES','NO','DEPENDS','EXPLANATORY'].includes(e.conclusion),'answer')
    requireValid(!['YES','NO'].includes(e.conclusion)||e.answer.toUpperCase().startsWith(e.conclusion+'.'),'verdict')
    requireValid(Array.isArray(e.citations)&&e.citations.length>0&&e.citations.length<=8,'sources')
    const citations=e.citations.map(c=>{
      requireValid(sources.has(c.sourceId)&&clean(c.section,150)&&clean(c.url,500)&&/^https:\/\/(?:infinitythewiki\.com|(?:[a-z0-9-]+\.)*corvusbelli\.com)\/[^\s<>]+$/.test(c.url),'citation')
      return {sourceId:c.sourceId,section:c.section,url:c.url}
    })
    requireValid(citations.some(c=>c.sourceId==='its-season-18')===(e.scope==='ITS18'),'its')
    const record={id:e.id,revision:e.revision,scope:e.scope,keys,answer:e.answer,conclusion:e.conclusion,citations,matchType:'LIVE_EXACT',score:1,certainty:'EXPLICIT RULES ANSWER'}
    for(const k of keys){
      requireValid(!byQuestion.has(k)||byQuestion.get(k).id===e.id,'duplicate')
      for(const id of bundled.get(k)||[])requireValid(Array.isArray(e.supersedes)&&e.supersedes.includes(id),'bundled-conflict')
      byQuestion.set(k,record)
    }
    byId.set(e.id,record)
  }
  return {events:doc.events,byQuestion}
}
const staging=new AsyncLocalStorage()
let active={events:[],byQuestion:new Map()}
export function liveRuling(question,its=true){
  const r=(staging.getStore()||active).byQuestion.get(keyOf(question))
  return r&&(its||r.scope==='CORE')?r:null
}

// A moving raw branch URL can remain cached for minutes. Ask Git for
// the one public ref first, then fetch the immutable JSON only on changes.
const git='https://github.com/lobo0705infinity-sketch/LoboInfinityPortal.git'
const ref='refs/heads/llh-live-rulings'
const packet=s=>(4+Buffer.byteLength(s)).toString(16).padStart(4,'0')+s
const request=packet('command=ls-refs\n')+'0001'+packet('ref-prefix '+ref+'\n')+'0000'
export async function branchHead(fetcher=fetch){
  const res=await fetcher(git+'/git-upload-pack',{
    method:'POST',redirect:'error',signal:AbortSignal.timeout(4500),
    headers:{'git-protocol':'version=2','content-type':'application/x-git-upload-pack-request',accept:'application/x-git-upload-pack-result'},
    body:request
  })
  requireValid(res.status===200,'git-'+res.status)
  const body=await res.text()
  for(let off=0;off<body.length;){
    const len=parseInt(body.slice(off,off+4),16)
    if(!(len>=4)||off+len>body.length)break
    const [sha,name]=body.slice(off+4,off+len).trim().split(' ')
    if(name===ref&&/^[0-9a-f]{40}$/.test(sha))return sha
    off+=len
  }
  throw Error('missing-ref')
}

async function readHead(){
  try{return await branchHead()}
  catch{
    // Older transports can advertise refs via upload-pack discovery.
    const res=await fetch(git+'/info/refs?service=git-upload-pack',{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(3500)})
    requireValid(res.status===200,'discovery-'+res.status)
    const hit=(await res.text()).match(/([a-f0-9]{40}) refs\/heads\/llh-live-rulings(?:\n|\x00)/)
    requireValid(hit,'discovery-ref')
    return hit[1]
  }
}
export function createSync({dir,onHead,base=[],head=readHead,fetcher=fetch,verify=async()=>{},log=console.log}){
  const file=join(dir,'live-v1.json')
  let last='',busy=false,errors=0,commit='',polls=0,failedRefs=0
  async function apply(raw,disk=false){
    requireValid(Buffer.byteLength(raw)<=max,'size')
    const fingerprint=hash(raw)
    if(last!==fingerprint){
      const next=compileFeed(JSON.parse(raw),active.events,base)
      const started=Date.now()
      // Preflight every newly activated ruling, without replacing the live map.
      const changed=[...new Set(next.byQuestion.values())].filter(r=>r.revision>active.events.length)
      await staging.run(next,async()=>{
        for(const r of changed)await verify(next.events[r.revision-1])
      })
      if(!disk){
        await mkdir(dir,{recursive:true,mode:0o700})
        const tmp=join(dir,randomUUID()+'.tmp')
        try{await writeFile(tmp,raw,{mode:0o600,flag:'wx'});await rename(tmp,file)}
        finally{await unlink(tmp).catch(()=>{})}
      }
      active=next
      last=fingerprint
      log('LLH_LIVE '+JSON.stringify({revision:active.events.length,keys:active.byQuestion.size,sha256:last,source:disk?'disk':'github',verifiedMs:Date.now()-started,at:new Date().toISOString()}))

    }
  }
  return {
    async restore(){try{await apply(await readFile(file,'utf8'),true)}catch(e){if(e.code!=='ENOENT')log('LLH_LIVE restore rejected')}},
    async poll(){
      if(busy)return
      busy=true
      try{
        let next=''
        try{
          next=await head()
          if(failedRefs)log('LLH_REF restored')
          failedRefs=0
        }catch(e){
          if(++failedRefs===1||failedRefs%75===0)log('LLH_REF degraded '+(/^[a-z0-9-]+$/.test(e.message)?e.message:e.name))
        }
        if(++polls%75===1)log('LLH_REF '+JSON.stringify({head:next,revision:active.events.length}))
        if(next&&next===commit)return
        const url=next?endpoint.replace('/llh-live-rulings/','/'+next+'/'):endpoint+'?slot='+Math.floor(Date.now()/8000)
        const res=await fetcher(url,{redirect:'error',signal:AbortSignal.timeout(5500),cache:'no-store'})
        requireValid(res.status===200,'http-'+res.status)
        let size=0
        const buffers=[]
        for await(const chunk of res.body){size+=chunk.length;requireValid(size<=max,'size');buffers.push(chunk)}
        await apply(Buffer.concat(buffers).toString('utf8'))
        commit=next
        if(next&&onHead)void onHead(next).catch(()=>console.warn('LLH_BLIND request unavailable'))
        if(errors)log('LLH_LIVE recovered')
        errors=0
      }catch(e){
        if(++errors===1||errors%75===0)log('LLH_LIVE rejected '+(/^[a-z0-9-]{1,30}$/.test(e.message)?e.message:e.name)+' retained='+active.events.length)
      }finally{busy=false}
    }
  }
}
