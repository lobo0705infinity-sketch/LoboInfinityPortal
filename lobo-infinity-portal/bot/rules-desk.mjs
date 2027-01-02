import { randomUUID, createHash } from 'node:crypto'
import { mkdir, readdir, readFile, writeFile, rename, unlink } from 'node:fs/promises'
import { join } from 'node:path'

const root = () => join(process.env.BOT_FEEDBACK_PATH || '/data/bot-feedback', 'rules-v1')
const path = (folder, id) => join(root(), folder, id + '.json')
async function get(folder,id) {
  try { return JSON.parse(await readFile(path(folder,id),'utf8')) }
  catch(e) { if(e.code !== 'ENOENT') throw e }
}
async function save(folder,id,value) {
  await mkdir(join(root(),folder),{recursive:true,mode:0o700})
  const tmp=path(folder,randomUUID())+'.tmp'
  await writeFile(tmp,JSON.stringify(value),{mode:0o600})
  await rename(tmp,path(folder,id))
}
const digest = s => createHash('sha256').update(s).digest('hex')
const scope = (guild,its,question) => digest(JSON.stringify([guild,its,question.trim().replace(/\s+/g,' ')]))

const indexes=new Map()
function alias(guild,its,q){
  return scope(guild,its,plain(q).normalize('NFC').toLowerCase().trim().replace(/\s*[?.]+$/,''))
}
function remember(map,k,key){
  map.set(k,map.has(k)&&map.get(k)!==key?null:key)
}
async function indexApprovals(){
  const dir=root()
  if(!indexes.has(dir))indexes.set(dir,(async()=>{
    const map=new Map(), snapshot=[]
    let unmatched=0,invalid=0
    const files=await readdir(join(dir,'approved')).catch(e=>{if(e.code==='ENOENT')return [];throw e})
    for(const name of files.sort()){
      if(!name.endsWith('.json'))continue
      const key=name.slice(0,-5)
      try{
        const record=await get('approved',key)
        snapshot.push([key,record])
        if(/^[a-f0-9]{64}$/.test(record.alias)){remember(map,record.alias,key);continue}
        if(!/^[a-f0-9-]{32,36}$/.test(record.report)){unmatched++;continue}
        const report=await get('reports',record.report)
        const q=report?.result?.question
        if(!q||scope(report.guild,report.its,q)!==key){unmatched++;continue}
        remember(map,alias(report.guild,report.its,q),key)
      }catch{invalid++}
    }
    if(snapshot.length){
      const id=digest(JSON.stringify(snapshot))
      try{
        if(!await get('approved-snapshots',id))await save('approved-snapshots',id,snapshot)
        if(digest(JSON.stringify(await get('approved-snapshots',id)))!==id)throw Error('snapshot')
      }catch{console.warn('LLH_APPROVALS snapshot unavailable')}
    }
    console.log('LLH_APPROVALS '+JSON.stringify({files:files.filter(n=>n.endsWith('.json')).length,read:snapshot.length,unmatched,invalid,collisions:[...map.values()].filter(x=>x===null).length}))
    return map
  })().catch(e=>{indexes.delete(dir);throw e}))
  return indexes.get(dir)
}
export async function auditApprovals(){await indexApprovals()}
async function approvedFor(guild,its,question,key){
  const direct=await get('approved',key)
  if(direct)return direct
  const other=(await indexApprovals()).get(alias(guild,its,question))
  return other?get('approved',other):undefined
}

const clip = (s,n) => s.length>n ? s.slice(0,n-1)+'…' : s
const quiet = {allowedMentions:{parse:[]}}
const privateReply = (i,content,extra={})=>i.reply({content,...extra,flags:64,...quiet})
const row = (...components)=>({type:1,components})
const button = (action,id,label,style=2)=>({type:2,style,label,custom_id:'rd:'+action+':'+id})
const input = (label,id,max_length,required=true)=>row({type:4,style:2,label,custom_id:id,max_length,required})
const modal = (action,id,title,...components)=>({custom_id:'rd:'+action+':'+id,title,components})
const owner = async i => {
  if(!i.guildId || !i.user?.id) return false
  const app=i.client.application
  const account=app.owner || (await app.fetch()).owner
  return i.user.id===(account?.ownerId || account?.id)
}
let lastSweep=0
async function storeContext(record) {
  await save('contexts',record.id,record)
  if(Date.now()-lastSweep<3600000)return
  lastSweep=Date.now()
  void (async()=>{
    for(const name of await readdir(join(root(),'contexts'))){
      if(!name.endsWith('.json'))continue
      const id=name.slice(0,-5)
      if((await get('contexts',id))?.at<Date.now()-30*86400000)await unlink(path('contexts',id))
    }
  })().catch(()=>console.warn('Rules history cleanup failed'))
}

// Paired N5.3 clauses manually checked against the official English and Spanish wiki.
// Only apply to the matching benchmark revision, never to arbitrary generated prose.
const pairs = {
  'unconscious-mimetism-off':['Mimetism','Mimetismo','El Mimetismo deja de funcionar mientras la tropa está Inconsciente.'],
  'unconscious-mimetism-retained':['Mimetism','Mimetismo','El Mimetismo deja de funcionar mientras la tropa está Inconsciente.'],
  'unconscious-immunity-off':['Immunity','Inmunidad','La Inmunidad deja de funcionar mientras la tropa está Inconsciente.'],
  'unconscious-immunity-retained':['Immunity','Inmunidad','La Inmunidad deja de funcionar mientras la tropa está Inconsciente.'],
  'unconscious-automatic-effects':['Unconscious_State','Inconsciente','Las habilidades especiales y el equipo automáticos dejan de funcionar en estado Inconsciente.'],
  'nwi-mimetism-retained':['No_Wound_Incapacitation','Sin_Incapacidad_por_Herida','El Mimetismo sigue funcionando al activar Sin Incapacidad por Herida.'],
  'dogged-mimetism-retained':['Dogged','Tenaz','El Mimetismo sigue funcionando al activar Tenaz.']
}
function comparison(r){
  const pair=pairs[r.benchmark?.id]
  if(!pair || r.answerSource!=='APPROVED_BENCHMARK' || !r.versions?.some(v=>v.id==='infinity-rules-n5.3'))return
  if(pairedHashes[r.benchmark.id]!==digest(r.deepSeek.answer))return
  const base='https://infinitythewiki.com/'
  return {text:pair[2],links:[pair,['Unconscious_State','Inconsciente']].map(([en,es])=>base+en+' · '+base+'es/'+es).join('\n')}
}
const pairedHashes={
  "unconscious-mimetism-off": "36c43e313c520e74761eb609bc6daa7dcb7c6fd1fa47ed77bc2280980914162c",
  "unconscious-mimetism-retained": "ee71e1cf8e513b663fd833bcf70ddfb6095a96cb81d4b41739ef9fa1b71db9f5",
  "unconscious-automatic-effects": "72fac27a11a41aecab366fcfd2e82cf00cb8111cfa34756ffc5f1ee4d7cfa1b6",
  "dogged-mimetism-retained": "8607c3f2ae49a352b3c89d9a33e9d7bab4be7d4c46dcd104aa14adb347352904",
  "nwi-mimetism-retained": "1d20d5735f76f4ba0b1bc29955cdc72c710cd139e53c015843fe324ef54d3766",
  "disconnected-mimetism-off": "f8f9b7e307ad46e0c64da94ded0d637eea55ddb5d0774c6aa0327d3ff3090336",
  "disconnected-peripheral-retained": "e2c46270eadd0d2e625befcaca0a81c13636f7937f4170acd88351222ee79989",
  "unconscious-immunity-off": "2acbb968a8cd07b02e2873199c1e00905897f3f9cb70a0ae71c1bdac34017374",
  "unconscious-immunity-retained": "fe44cb8e36ab60018720235a35ccf0d8e6528c4ffad4022b6024d5a2e1286038",
  "iguana-speedball-escape-system": "50d9d4ae62f7b0e30cca9fc99134dddfb3a78d12c58d99263a3016db60b3119f",
  "direct-template-own-starting-position": "bcb1709295a6d977a70f48c0f93375981fb8733f9e17d627d9299740835f7c5f"
}
function badge(r){
  if(r.answerSource==='PENDING_OPENAI')return '🟡 AI answer · Pending Commissioner review'
  if(r.validationReason)return '🟠 Ruling could not be verified'
  if(/No relevant official|No verifiable/.test(r.limitation||''))return '🔴 Insufficient evidence'
  if(/DeepSeek was unavailable.*402/i.test(r.limitation||''))return '🟠 AI unavailable · API balance issue'
  if(/UNAVAILABLE/.test(r.status||''))return '🟠 Rules service unavailable'
  if(r.discrepancy)return '🟠 Language discrepancy · Commissioner review'
  if(!r.deepSeek?.answer || /INSUFFICIENT|UNAVAILABLE/i.test([r.status,r.deepSeek.certainty,r.deepSeek.conclusion].join(' ')))return '🔴 Insufficient evidence'
  if(r.answerSource==='LOBO_TO_RULING')return '🟡 Lobo TO ruling · pending clarification'
  if(r.answerSource==='COMMISSIONER')return '🟢 Commissioner ruling'
  if(r.benchmark?.matchType==='LOCAL_INTERPRETATION')return '🟡 Benchmark interpretation'
  if(r.answerSource==='APPROVED_BENCHMARK')return '🟢 Verified ruling'
  if(r.deepSeek.interpretationRequired || /INTERPRET/.test(r.deepSeek.certainty)||!r.deepSeek.sources?.length)return '🟡 Interpretation'
  return r.answerSource==='VERIFIED_RULES'||r.deepSeek.certainty==='EXPLICIT RULES ANSWER'?'🔵 Explicit rule':'🟡 Interpretation'
}
function details(r){
  return [r.reference,r.discrepancy,...(r.deepSeek?.sources||[]).map(s=>[s.title,s.version,s.section,s.page,s.url].filter(Boolean).join(' · ')), comparison(r)?.links].filter(Boolean).join('\n')||'No supporting reference was returned.'
}
function rulingIssue(r){
  const why=r.validationReason||''
  const limit=r.limitation||''
  if(why==='unresolved'||/No relevant official|No verifiable/.test(limit))
    return ['Rules question unresolved','The selected rules did not resolve this interaction. Include the skill, the game state and whether the trooper declared an ARO, or ask the tournament organizer.']
  if(why.includes('citation'))
    return ['Missing or invalid sources','LLH could not verify the citations for the proposed answer. Use Report Error to request a source check.']
  if(/contradict|unsupported assumption|ambigu/.test(why))
    return ['Conflicting answer','The proposed ruling contained a contradiction or an unsupported assumption. Use Report Error to request review.']
  if(why||/did not complete/.test(limit))
    return ['Incomplete AI response','The answer was incomplete or had a formatting error. Try once more. If it happens again, report it.']
  if(/credit balance|quota|spend(ing)? limit|402/i.test(limit))
    return ['AI billing limit reached',/credit balance|402/i.test(limit)
      ? 'The bot has no API credits left. Only the bot owner can restore them. You do not need to add credits or resubmit.'
      : 'The bot reached a quota or spending limit. The bot owner needs to check billing and limits. Retrying now will not help.']
  if(/rate limit/i.test(limit))return ['AI rate limit reached','The temporary rate limit was reached. Wait a minute, then try again.']
  if(/not configured|HTTP 40[13]/.test(limit))return ['AI access unavailable','The bot’s AI access is missing or not configured correctly. Ask the bot owner to check the connection.']
  if(/HTTP 429/.test(limit))return ['AI request limited','OpenAI declined the request. Limit type unavailable. Try again later or report the error if it continues.']
  if(/UNAVAILABLE/.test(r.status||''))return ['AI service unavailable','LLH could not complete the request. Try again later. If it continues, report the error.']
}
// Preserve reviewed text and translation hashes when displaying the verdict.
function directAnswer(r, text){
  if(!/^(?:YES|NO)$/.test(r.deepSeek?.conclusion) ||
     !/^(?:can|could|does|do|is|are|may|must|will|would|should|has|have)\b/i.test(r.question?.trim()) ||
     /^(?:yes|no|it depends|depends|only if|sometimes|usually|generally)\b/i.test(text.trim()) ||
     r.answerSource==='COMMISSIONER' || r.spanish) return text
  return (r.deepSeek.conclusion==='YES'?'Yes. ':'No. ')+text
}
function panel(record,stored){
  const {id,result:r,its,lang}=record
  const issue=!r.deepSeek?.answer && rulingIssue(r)
  if(issue){
    const [title,explanation]=issue
    const message=stored?explanation:explanation.replace(/Use Report Error.*|report (it|the error).*$/i,'Ask the organizer for help.')
    return {...quiet,embeds:[{title:'🟠 '+title,color:0xe68a22,
      description:'**'+clip(r.question,1000)+'**\n\n'+message,
      footer:{text:'No ruling issued · '+(its?'ITS included':'Core + FAQ')}}],
      components:stored?[row(button('report',id,'Report Error',4))]:[]}
  }
  const pair=comparison(r)
  const display=lang==='es'&&pair ? pair.text : directAnswer(r,record.answer)
  const summary=display.length>1200 ? (display.slice(0,1190).replace(/[^.!?]*$/,'').trim() || clip(display,1195)) : display
  const note=r.discrepancy?'EN / ES differ · See Full Explanation':pair?'EN / ES agree on this rule · N5.3': 'EN / ES comparison unavailable'
  const pages=[...new Set((r.deepSeek?.sources||[]).map(s=>s.page).filter(Boolean))].slice(0,5)
  const embed={title:badge(r),description:[ '**'+clip(r.question,1000)+'**',summary,summary!==display&&stored?'See Full Explanation for conditions and exceptions.':'',pages.length?'📖 '+pages.join(' · '):'',stored?'':'Controls unavailable.'].filter(Boolean).join('\n\n'),
    fields:[],color:0x206d88,footer:{text:[its?'ITS included':'Core + FAQ',note,lang==='es'&&!pair&&!r.spanish?'English fallback':''].filter(Boolean).join(' • ')}}
  return {...quiet,embeds:[embed],components:stored?[row(button('sources',id,'View Sources'),button('full',id,'Full Explanation'),button('report',id,'Report Error',4))]:[]}
}

// Group only equivalent text. Preserve signs, numbers, negations, server,
// language and ITS scope. A report is never classified by its question text.
function plain(q){return q.trim().replace(/^question\s*:\s*/i,'')}
function groupKey(r){return digest(JSON.stringify([alias(r.guild,r.its,plain(r.result.question)),r.lang||'en']))}
function development(r){
  return process.env.LLH_REVIEW_MODE==='development'||r.development===true || r.test===true || ['test','development','regression','fixture'].includes(r.origin) ||
    (process.env.RAILWAY_SERVICE_ID && !/^\d{15,22}$/.test(String(r.guild)) && !process.env.BOT_FEEDBACK_PATH)
}
async function reports(){
  const names=await readdir(join(root(),'reports')).catch(e=>{if(e.code==='ENOENT')return [];throw e})
  const all=[]
  for(const name of names)if(/^[a-f0-9-]{32,36}\.json$/.test(name)){
    const item=await get('reports',name.slice(0,-5))
    if(item&&item.id===name.slice(0,-5))all.push(item)
  }
  return all
}
export function reviewGroups(items,guild){
  const groups=new Map()
  for(const item of items){
    if(item.closed||item.guild!==guild||development(item))continue
    const key=groupKey(item)
    if(!groups.has(key))groups.set(key,[])
    groups.get(key).push(item)
  }
  return [...groups.values()].map(rows=>{
    rows.sort((a,b)=>Number(!!a.auto)-Number(!!b.auto)||b.reported-a.reported)
    return {item:rows[0],rows,first:Math.min(...rows.map(r=>r.reported))}
  }).sort((a,b)=>Number(!!a.item.auto)-Number(!!b.item.auto)||a.first-b.first)
}
let lookup
export function connectReviewLookup(retrieve){lookup=retrieve}
async function activeAnswer(item,withPrior=true){
  if(!lookup)return null
  const {guild,its,lang,key,result:{question}}=item
  const prior=withPrior?await approvedFor(guild,its,question,key):undefined
  // The pending callback ends the lookup before either the AI or its cache.
  return lookup({question,its,lang,prior,cacheScope:guild,pending:async()=>({})})
}
export async function checkReview(item){
  const current=await activeAnswer(item)
  const answer=current?.deepSeek?.answer
  if(!answer||!['COMMISSIONER','APPROVED_BENCHMARK','VERIFIED_RULES','LOBO_TO_RULING','EVIDENCE_BOUNDED_RULES'].includes(current.answerSource))return null
  const same=answer.trim()===String(item.answer).trim()
  return {answer,same,source:current.answerSource,label:same?'Already covered by current ruling':'Current ruling differs from saved answer'}
}
const batches=new Map()
async function review(i){
  if(!await owner(i))return privateReply(i,'Only the bot owner can review rulings.')
  await i.deferReply({flags:64})
  const pending=reviewGroups(await reports(),i.guildId)
  if(!pending.length)return i.editReply({content:'No pending rules reports in this server.'})
  const {item,rows}=pending[0]
  const {id,result:r}=item
  const current=await checkReview(item)
  const differing=current?rows.filter(x=>x.answer?.trim()!==current.answer.trim()).length:0
  const heading=current?current.label+' ('+current.source+') • '+differing+' differing answer(s)\n':''
  const file=[heading,current?.answer,...rows.map((x,j)=>[
    'Report '+(j+1)+(x.auto?' (automatic)':' (player report)'),current?(x.answer?.trim()===current.answer.trim()?'Matches current ruling':'Superseded or disputed — compare current ruling'):'',x.result.question,x.answer,details(x.result),
    JSON.stringify(x.result.versions),x.result.benchmark?.id,x.reason].join('\n\n'))].filter(Boolean).join('\n\n')
  // Freeze exactly which records the owner reviewed, even if new ones arrive.
  const token=randomUUID()
  for(const [k,v] of batches)if(v.until<Date.now())batches.delete(k)
  batches.set(token,{id,ids:rows.map(x=>x.id),until:Date.now()+3600000})
  const stale=!!current&&!current.same
  const approve=button('approve',token,'Approve Answer',3)
  if(stale)approve.disabled=true
  return i.editReply({...quiet,content:pending.length+' pending • '+(item.its?'ITS included':'Core only')+' • '+rows.length+' report(s)\n'+heading+
    clip(r.question,290)+'\n\n'+clip(item.answer,530)+(current?'\n\nCurrent ruling\n'+clip(current.answer,400):'')+
    '\n\nReported issue\n'+clip(item.reason||'',290)+'\nActions apply to the attached group.',
    files:[{attachment:Buffer.from(file),name:'ruling.txt'}],components:[row(approve,button('correct',token,'Correct Answer',1),button('dismiss',token,'Dismiss Report'))]})
}
// Owner-authorized batch, keyed by original report time and question digest.
// Never infer a target from its position in a moving queue.
const decisions=[[1798300584165,"9bd0827f8578ce369b64b34bfa1ff03110dc76329f3f8dbc840c808845e74dd6","dismiss"],[1797883850126,"6e5ccd6c5e7550d6ac8a4fc869fa7f070ecc149f1e6289dcdaf2d6fb29071ef2","dismiss"],[1797918622264,"a11e7f50c6517d8fc8fccab91c480219f93e331ff2b2d0423806fff068e3c7f4","dismiss"],[1798491665302,"c0eb8d3678126dacfd2ca4dda1750ea6caf7e0e40e44906adf8e491390e9cd36","approve"],[1798589163189,"d7f874fdff601e55f773423991c5285540f8ece82d50e746856823b142f79681","save"],[1798831717983,"0fc6c0f1b3e82a7772acabaade7e5daa32697b806f4337eb5151debce02a1490","dismiss"],[1798837198700,"6447e72d82ab2c3eeab2a0a8636dffde2072d7ca2deebfd95b91af34e602c9e1","dismiss"],[1798838319712,"6447e72d82ab2c3eeab2a0a8636dffde2072d7ca2deebfd95b91af34e602c9e1","dismiss"],[1798838927063,"6447e72d82ab2c3eeab2a0a8636dffde2072d7ca2deebfd95b91af34e602c9e1","dismiss"],[1798839544441,"6447e72d82ab2c3eeab2a0a8636dffde2072d7ca2deebfd95b91af34e602c9e1","approve"]]

const batchId='commissioner-20270102'
export async function applyReviewedBatch(){
  if(await get('migrations',batchId))return
  const all=await reports()
  const map=await indexApprovals()
  const selected=[]
  for(const [i,[ts,hash,action]] of decisions.entries()){
    const matches=all.filter(r=>r.reported===ts && digest(r.result.question.trim().replace(/\s+/g,' '))===hash)
    if(matches.length!==1)throw Error('match-'+(i+1))
    const item=matches[0]
    if(!item.its||!!item.auto!==(i!==0)||item.key!==scope(item.guild,item.its,item.result.question)||
      (item.closed&&item.batch!==batchId))throw Error('changed-'+(i+1))
    const current=await activeAnswer(item,false)
    if(!current?.deskVersion)throw Error('version-'+(i+1))
    if(i===0&&!/^No\./i.test(current.deepSeek?.answer||''))throw Error('hidden')
    if(i===1&&!/can still use Alert/i.test(current.deepSeek?.answer||''))throw Error('alert')
    let approval
    if(action!=='dismiss'){
      const normalized=alias(item.guild,item.its,item.result.question)
      const existing=await approvedFor(item.guild,item.its,item.result.question,item.key)
      if(existing&&existing.batch!==batchId)throw Error('conflict-'+(i+1))
      if(i===3&&current.benchmark?.id!=='speculative-attack-miss-dodge')throw Error('dodge')
      if(i===4&&current.benchmark?.id!=='combat-jump-explosion-intended-dodge')throw Error('landing')
      if(i===9&&!/Idle, that member is still eligible for the second Skill/i.test(item.answer))throw Error('jump')
      const reference=i===9?'https://infinitythewiki.com/Fireteams_in_the_Active_Turn':i===4?
        'https://infinitythewiki.com/Combat_Jump • https://infinitythewiki.com/Dodge':
        'https://infinitythewiki.com/Speculative_Attack • https://infinitythewiki.com/Dodge'
      const answer=i===9?item.answer:current.deepSeek.answer
      approval=existing||{answer,reference,version:current.deskVersion,at:Date.now(),report:item.id,alias:normalized,batch:batchId}
    }
    selected.push({item,approval,action})
  }
  if(!await get('review-history',batchId))await save('review-history',batchId,selected.map(x=>x.item))
  for(const {item,approval,action} of selected){
    if(approval){
      await save('approved',item.key,approval)
      remember(map,approval.alias,item.key)
    }
    if(!item.closed)await save('reports',item.id,{...item,action,batch:batchId,closed:Date.now()})
  }
  let verified=0
  for(const {item,approval,action} of selected){
    const saved=await get('reports',item.id)
    if(!saved.closed||saved.action!==action||saved.batch!==batchId)throw Error('readback')
    if(approval){
      const result=await activeAnswer(item)
      if(result.answerSource!=='COMMISSIONER'||result.deepSeek.answer!==approval.answer)throw Error('routing')
      verified++
    }
  }
  const latest=selected.at(-1).item
  const variants=selected.slice(5).filter(({item})=>item.guild===latest.guild)
  for(const {item} of variants){
    const routed=await activeAnswer(item)
    if(routed.answerSource!=='COMMISSIONER'||routed.deepSeek?.answer!==latest.answer)throw Error('duplicate-route')
  }
  const receipt={fireteamVerified:variants.length,closed:10,approved:2,corrected:1,dismissed:7,verified,otherOpen:(await reports()).filter(r=>!r.closed).length}
  await save('migrations',batchId,receipt)
  console.log('LLH_DECISIONS '+JSON.stringify(receipt))
}
const generating=new Map()
async function pendingAnswer({key,version,models,lang,its,guild,origin},ask){
  if(development({guild,origin}))return ask()
  const id=digest(JSON.stringify([key,version,models,lang])).slice(0,32)
  if(generating.has(id))return generating.get(id)
  const work=(async()=>{
    const old=await get('reports',id)
    if(old&&!old.closed)return old.result
    if(old?.action==='dismiss'||old?.action==='merged')return {question:old.result.question,versions:old.result.versions,status:'INSUFFICIENT',limitation:'This suggestion was dismissed. No verified ruling is available.'}
    const result=await ask()
    if(result.answerSource==='PENDING_OPENAI'&&result.deepSeek.sources.length){
      const at=Date.now()
      await save('reports',id,{id,key,version,lang,its,guild,result,at,reported:at,answer:result.deepSeek.answer,
        reason:'Automatic OpenAI candidate — check the cited rules before approving.',auto:true})
    }
    return result
  })()
  generating.set(id,work)
  try{return await work}finally{generating.delete(id)}
}
const busy=new Set()
async function control(i,action,token){
  const admin=['approve','correct','dismiss','save'].includes(action)
  if(admin&&!await owner(i))return privateReply(i,'Only the bot owner can review rulings.')
  const batch=admin?batches.get(token):null
  if(admin&&(!batch||batch.until<Date.now()))return privateReply(i,'This item expired. Reopen the review queue.')
  const id=admin?batch.id:token
  const item=await get(admin?'reports':'contexts',id)
  if(!item||item.guild!==i.guildId||item.closed||(!admin&&item.at<Date.now()-30*86400000))return privateReply(i,'This item expired or was resolved. Run /rules again.')
  const r=item.result
  if(action==='sources'||action==='full'){
    const message=action==='sources'?details(r):[r.question,item.answer,item.profile,details(r)].filter(Boolean).join('\n\n')
    return privateReply(i,clip(message,1900),message.length>1900?{files:[{attachment:Buffer.from(message),name:'rule.txt'}]}:{})
  }
  if(action==='report')return i.showModal(modal('submit',id,'Report a rules error',input('What should we check?','reason',1000)))
  if(action==='submit'){
    if(development(item))return privateReply(i,'Development checks are excluded from Commissioner review.')
    const reason=i.fields.getTextInputValue('reason').trim()
    if(!reason)return privateReply(i,'Please describe the problem.')
    const reportId=digest(id+i.user.id).slice(0,32)
    if(await get('reports',reportId))return privateReply(i,'Already reported.')
    await save('reports',reportId,{...item,id:reportId,reason,reported:Date.now()})
    return privateReply(i,'Sent privately for Commissioner review.')
  }
  if(action==='correct')return i.showModal(modal('save',token,'Correct this exact question',input('Corrected ruling','answer',1800),input('Rule, page or official source','reference',500),input('EN / ES difference and sources, if any','difference',700,false)))
  const lock=admin?groupKey(item):id
  if(!admin||busy.has(lock))return privateReply(i,'Please reopen the queue.')
  busy.add(lock)
  try{
    if((await get('reports',id)).closed)return privateReply(i,'Already resolved.')
    const rows=await Promise.all(batch.ids.map(k=>get('reports',k)))
    if(rows.some(other=>!other||other.closed||other.guild!==i.guildId||groupKey(other)!==lock))return privateReply(i,'This group changed. Reopen the review queue.')
    if(action!=='dismiss'){
      const live=await checkReview(item)
      if(action==='approve'&&live&&!live.same)return privateReply(i,'A different ruling is active. Use Correct Answer to override it explicitly.')
      const map=await indexApprovals()
      const normalized=alias(item.guild,item.its,r.question)
      const dest=map.get(normalized)||item.key
      const current=await get('approved',dest)
      if(action==='approve'&&current?.at>=item.at&&current.version===item.version)
        return privateReply(i,'A newer ruling exists. Dismiss this item or correct it explicitly.')
      const answer=action==='save'?i.fields.getTextInputValue('answer').trim():r.deepSeek?.answer
      const reference=action==='save'?i.fields.getTextInputValue('reference').trim():details(r)
      if(!answer||!reference||(!r.deepSeek?.answer&&action==='approve'))return privateReply(i,'A ruling and source are required.')
      const discrepancy=action==='save'?i.fields.getTextInputValue('difference')?.trim():r.discrepancy
      if(current)await save('approval-history',digest(JSON.stringify([dest,current])),{key:dest,record:current})
      const version=(await activeAnswer(item,false))?.deskVersion||item.version
      await save('approved',dest,{answer,reference,discrepancy,version,at:Date.now(),report:id,alias:normalized})
      remember(map,normalized,dest)
    }
    const closed=Date.now()
    for(const other of rows)await save('reports',other.id,{...other,closed,action:other.id===id?action:'merged',resolvedWith:id,decision:action})
    batches.delete(token)
    return i.update({...quiet,content:'Resolved. Run /rules review:True for the next report.',components:[],attachments:[]})
  }finally{busy.delete(lock)}
}
export async function runPrivateTest(i,ask,{question,its,lang}){
  await i.deferReply({flags:64})
  const result=await ask({question,its,lang})
  const answer=result.deepSeek?.answer||result.limitation||'No ruling returned.'
  const payload=panel({id:'',result,answer,its,lang},false)
  const embed=payload.embeds[0]
  embed.title=result.deepSeek?.answer?'Private test • AI only':'Private test • '+embed.title
  embed.footer={text:'No saved rulings or review submission • '+(its?'ITS included':'Core + FAQ')}
  embed.description=embed.description.replace(/\n+Controls unavailable\.$/,'')
  if(answer.length>1200)payload.files=[{attachment:Buffer.from(answer),name:'answer.txt'}]
  await i.editReply(payload)
  return result
}

export function rulesDesk(retrieve,format,logger,quickReplyMs,blind){
  return async i=>{
    const command=i?.isChatInputCommand?.()&&i.commandName==='rules'
    const match=/^rd:(\w+):([a-f0-9-]{32,36})$/.exec(i?.customId||'')
    if(!command&&!match)return false
    try{
      if(match&&match[1]!=='ask'){await control(i,match[1],match[2]);return true}
      const its=command?i.options.getBoolean?.('its')!==false:match[2][0]==='1'
      const lang=(command?i.options.getString('language'):match[2][1]==='1'?'es':'en')==='es'?'es':'en'
      if(command&&i.options.get?.('test')?.value===true){
        if(!await owner(i))return privateReply(i,'Only the bot owner can run private tests.')
        const question=i.options.getString('question')?.trim()
        if(!question||!blind)return privateReply(i,'Include a question for private testing.')
        await runPrivateTest(i,blind,{question,its,lang})
        return true
      }
      if(command&&i.options.getBoolean?.('review')){await review(i);return true}
      const question=(command?i.options.getString('question'):i.fields.getTextInputValue('question'))?.trim()
      const privately=command && i.options.getBoolean?.('private')===true
      if(privately && !question)return await privateReply(i,'Include the question option for a private answer.')
      if(!question){
        if(!command)return await privateReply(i,'Enter a question.')
        await i.showModal(modal('ask',Number(its)+String(Number(lang==='es'))+'0'.repeat(30),'Ask a rules question',input('Infinity N5 question','question',1000)))
        return true
      }
      if(privately)await i.deferReply({flags:64})
      const key=scope(i.guildId,its,question)
      let timer
      const task=(async()=>{
        const prior=await approvedFor(i.guildId,its,question,key).catch(e=>{if(e.code==='EACCES'||e.code==='EROFS')return undefined;throw e})
        const origin=i.development||i.test?'development':i.origin
        const pending=(version,models,ask)=>pendingAnswer({key,version,models,lang,its,guild:i.guildId,origin},ask)
        const result=await retrieve({question,its,lang,prior,pending,cacheScope:i.guildId})
        const answer=String(result.deepSeek?.answer||result.limitation||'No reliable answer available.').replace(/\bC\d{4}\b/g,'').trim()
        const profile=format(result).embeds[0].fields.find(f=>f.name==='OFFICIAL ARMY PROFILE')?.value
        const record={id:randomUUID(),guild:i.guildId,at:Date.now(),its,lang,origin,key,version:result.deskVersion,result,answer,profile}
        let stored=true
        try{await storeContext(record)}catch{stored=false;logger.error?.('Rules history unavailable')}
        return panel(record,stored)
      })()
      if(privately){await i.editReply(await task);return true}
      let payload
      try{payload=await Promise.race([task,new Promise(resolve=>{timer=setTimeout(resolve,quickReplyMs)})])}
      finally{clearTimeout(timer)}
      if(!payload){await i.deferReply();await i.editReply(await task)}
      else await i.reply(payload)
    }catch(e){
      logger.error?.('Rules desk failed',e.name,e.code)
      const content='Rules assistant temporarily unavailable. Please try again.'
      if(i.deferred)await i.editReply({content}).catch(()=>{})
      else if(!i.replied)await privateReply(i,content).catch(()=>{})
    }
    return true
  }
}

export async function webRuling(retrieve,{question,its,guild,ai,notify,origin}) {
  const key=scope(guild,its,question)
  const prior=await approvedFor(guild,its,question,key)
  const pending=async(version,models,ask)=>{
    notify()
    if(!ai)return {needsAI:true}
    return pendingAnswer({key,version,models,lang:'en',its,guild,origin},ask)
  }
  const r=await retrieve({question,its,lang:'en',prior,pending,cacheScope:guild})
  if(r.needsAI)return {needsAI:true}
  const issue=!r.deepSeek?.answer && rulingIssue(r)
  return {title:issue?.[0]||badge(r),answer:(issue?.[1]||r.deepSeek?.answer||'No verified ruling was found. Ask your tournament organizer.').replace(/Use Report Error/g,'Use Report Error in Discord'),
    sources:[r.reference,r.discrepancy,...(r.deepSeek?.sources||[]).map(s=>[s.title,s.version,s.section,s.page,s.url].filter(Boolean).join(' · '))].filter(Boolean)}
}
