import {stat,readFile,mkdir,open,rename,unlink} from 'node:fs/promises'
import {dirname} from 'node:path'
import {createHash,randomUUID} from 'node:crypto'

// Detect both edits and atomic file replacements in a running worker.
export async function rulesFileRevision(paths) {
  const files = await Promise.all(paths.map(path => stat(path, { bigint: true })))
  return files.map(f => [f.dev, f.ino, f.size, f.mtimeNs, f.ctimeNs].join(':')).join('|')
}
const digest=value=>createHash('sha256').update(value).digest('hex')
const successful=r=>!r?.limitation&&!r?.validationReason&&!r?.needsAI&&(
  r?.status==='DEEPSEEK RULES ANSWER'||r?.status==='OPENAI RULES ANSWER'&&r?.answerSource==='PENDING_OPENAI')&&
  typeof r.deepSeek?.answer==='string'&&r.deepSeek.answer.trim()&&Array.isArray(r.deepSeek.sources)&&r.deepSeek.sources.length
// Avoid persisting questions or answers that look like player-specific private
// context, account IDs, email, shared game/list codes or arbitrary URLs. The
// cache is a convenience, not a moderation ledger. Unsafe inputs still run.
const privateText=/(?:[\w.+-]+@[\w.-]+\.\w{2,}|<@!?\d+>|\b\d{11,}\b|\bLLH-[A-F0-9]{16}\b|\b[A-Za-z0-9+/_-]{40,}={0,2}|https?:\/\/|\b(?:army code|player code|private list|my list|opponent.s list|my email|discord id|password|api key|access token)\b)/i
function safeResult(result,request){
  if(!successful(result)||privateText.test(request.question)||String(request.question).length>500||privateText.test(result.deepSeek.answer))return null
  const trusted=new Set((request.corpus.manifest?.sources||[]).map(s=>s.officialUrl).filter(Boolean))
  if(!result.deepSeek.sources.every(s=>typeof s.url==='string'&&trusted.has(s.url)))return null
  const {status,answerSource,spanish,versions,deepSeek,modelContext}=result
  const saved={status,answerSource,spanish,versions,deepSeek:{answer:deepSeek.answer,conclusion:deepSeek.conclusion,certainty:deepSeek.certainty,
    interpretationRequired:deepSeek.interpretationRequired,sources:deepSeek.sources.map(({id,title,version,page,section,url})=>({id,title,version,page,section,url}))},modelContext}
  const raw=JSON.stringify(saved)
  if(Buffer.byteLength(raw)>32000)return null
  return JSON.parse(raw)
}

export function createRulesAnswerCache({ limit = 1000, ttlMs = 86400000, now = Date.now, file, providerRevision, maxDiskBytes=8*1024*1024 } = {}) {
  const entries=new Map(),pending=new Map(),disk=new Map()
  const revisions=new WeakMap()
  let next=0,loading,writeQueue=Promise.resolve(),hits=0,misses=0
  function revision(object){
    if(object?.contentRevision)return object.contentRevision
    if(object?.revision)return object.revision
    if(!revisions.has(object))revisions.set(object,++next)
    return revisions.get(object)
  }
  function trim(map){
    for(const [key,value] of map)if(value.expires<=now())map.delete(key)
    while(map.size>limit)map.delete(map.keys().next().value)
  }
  async function readDisk(){
    if(!file)return
    if(!loading)loading=(async()=>{
      try{
        if((await stat(file)).size>maxDiskBytes)return
        const raw=JSON.parse(await readFile(file,'utf8'))
        if(raw.schema!==1||!Array.isArray(raw.entries)||raw.entries.length>limit)return
        for(const item of raw.entries){
          if(!/^[a-f0-9]{64}$/.test(item?.key)||!Number.isFinite(item.expires)||item.expires<=now()||item.expires>now()+ttlMs
            ||!successful(item.result)||Object.hasOwn(item.result,'question')||Buffer.byteLength(JSON.stringify(item.result))>32000)continue
          disk.set(item.key,{expires:item.expires,result:item.result})
        }
      }catch{/* Missing, corrupt or inaccessible cache is an ordinary miss. */}
    })()
    await loading
  }
  async function saveDisk(){
    const action=writeQueue.catch(()=>{}).then(async()=>{
      trim(disk)
      let payload
      do{
        payload=JSON.stringify({schema:1,entries:[...disk].map(([key,item])=>({key,...item}))})
        if(Buffer.byteLength(payload)<=maxDiskBytes)break
        disk.delete(disk.keys().next().value)
      }while(disk.size)
      if(Buffer.byteLength(payload)>maxDiskBytes)return
      await mkdir(dirname(file),{recursive:true,mode:0o700})
      const temp=file+'.'+randomUUID()+'.tmp'
      try{
        const handle=await open(temp,'wx',0o600)
        try{await handle.writeFile(payload);await handle.sync()}finally{await handle.close()}
        await rename(temp,file)
        const parent=await open(dirname(file),'r');try{await parent.sync()}finally{await parent.close()}
      }finally{await unlink(temp).catch(()=>{})}
    })
    writeQueue=action
    await action.catch(()=>{})
  }
  async function lookup(request, benchmarkIndex, provider) {
    const {question,corpus,modelResolution,cacheScope}=request
    const normalized=String(question).trim().replace(/\s+/g,' ')
    const rawKey=JSON.stringify([providerRevision||'memory',cacheScope||'',revision(corpus),revision(benchmarkIndex),normalized,modelResolution])
    const key=digest(rawKey)
    const persist=Boolean(file&&providerRevision&&cacheScope&&corpus.contentRevision&&benchmarkIndex.contentRevision&&modelResolution?.catalogRevision&&!privateText.test(normalized))
    const hit=entries.get(key)
    if(hit){
      entries.delete(key)
      if(now()<hit.expires){entries.set(key,hit);hits++;return {...structuredClone(hit.result),question}}
    }
    if(persist){
      await readDisk()
      const saved=disk.get(key)
      if(saved&&now()<saved.expires&&safeResult(saved.result,request)){
        disk.delete(key);disk.set(key,saved);entries.set(key,saved);trim(entries)
        hits++;return {...structuredClone(saved.result),question}
      }
    }
    if(pending.has(key)){hits++;return {...structuredClone(await pending.get(key)),question}}
    misses++
    const work=Promise.resolve().then(()=>provider(request)).then(async result=>{
      if(successful(result)){
        const expires=now()+ttlMs
        entries.set(key,{result:structuredClone(result),expires});trim(entries)
        const saved=persist?safeResult(result,request):null
        if(saved){disk.set(key,{result:saved,expires});await saveDisk()}
      }
      return result
    }).finally(()=>pending.delete(key))
    pending.set(key,work);return work
  }
  lookup.stats=async()=>{await readDisk();trim(entries);trim(disk);return {entryCount:new Set([...entries.keys(),...disk.keys()]).size,hits,misses,ttlMs,limit,persistent:Boolean(file)}}
  return lookup
}
