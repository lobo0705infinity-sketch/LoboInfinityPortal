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
  return scope(guild,its,q.normalize('NFC').toLowerCase().trim().replace(/\s*[?.]+$/,''))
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
async function review(i){
  if(!await owner(i))return privateReply(i,'Only the bot owner can review rulings.')
  await i.deferReply({flags:64})
  const pending=[]
  for(const name of await readdir(join(root(),'reports')).catch(e=>{if(e.code==='ENOENT')return [];throw e})){
    if(!name.endsWith('.json'))continue
    const record=await get('reports',name.slice(0,-5))
    if(record.guild===i.guildId&&!record.closed)pending.push(record)
  }
  const item=pending.sort((a,b)=>Number(!!a.auto)-Number(!!b.auto)||a.reported-b.reported)[0]
  if(!item)return i.editReply({content:'No pending rules reports in this server.'})
  const {id,result:r}=item
  const file=[r.question,item.answer,details(r),JSON.stringify(r.versions),r.benchmark?.id,item.reason].join('\n\n')
  return i.editReply({...quiet,content:pending.length+' pending • '+(item.its?'ITS included':'Core only')+'\n'+clip(r.question,400)+'\n\n'+clip(item.answer,650)+'\n\nReported issue\n'+clip(item.reason,600),
    files:[{attachment:Buffer.from(file),name:'ruling.txt'}],components:[row(button('approve',id,'Approve Answer',3),button('correct',id,'Correct Answer',1),button('dismiss',id,'Dismiss Report'))]})
}
const generating=new Map()
async function pendingAnswer({key,version,models,lang,its,guild},ask){
  const id=digest(JSON.stringify([key,version,models,lang])).slice(0,32)
  if(generating.has(id))return generating.get(id)
  const work=(async()=>{
    const old=await get('reports',id)
    if(old&&!old.closed)return old.result
    if(old?.action==='dismiss')return {question:old.result.question,versions:old.result.versions,status:'INSUFFICIENT',limitation:'This suggestion was dismissed. No verified ruling is available.'}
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
async function control(i,action,id){
  const admin=['approve','correct','dismiss','save'].includes(action)
  if(admin&&!await owner(i))return privateReply(i,'Only the bot owner can review rulings.')
  const item=await get(admin?'reports':'contexts',id)
  if(!item||item.guild!==i.guildId||item.closed||(!admin&&item.at<Date.now()-30*86400000))return privateReply(i,'This item expired or was resolved. Run /rules again.')
  const r=item.result
  if(action==='sources'||action==='full'){
    const message=action==='sources'?details(r):[r.question,item.answer,item.profile,details(r)].filter(Boolean).join('\n\n')
    return privateReply(i,clip(message,1900),message.length>1900?{files:[{attachment:Buffer.from(message),name:'rule.txt'}]}:{})
  }
  if(action==='report')return i.showModal(modal('submit',id,'Report a rules error',input('What should we check?','reason',1000)))
  if(action==='submit'){
    const reason=i.fields.getTextInputValue('reason').trim()
    if(!reason)return privateReply(i,'Please describe the problem.')
    const reportId=digest(id+i.user.id).slice(0,32)
    if(await get('reports',reportId))return privateReply(i,'Already reported.')
    await save('reports',reportId,{...item,id:reportId,reason,reported:Date.now()})
    return privateReply(i,'Sent privately for Commissioner review.')
  }
  if(action==='correct')return i.showModal(modal('save',id,'Correct this exact question',input('Corrected ruling','answer',1800),input('Rule, page or official source','reference',500),input('EN / ES difference and sources, if any','difference',700,false)))
  if(!admin||busy.has(id))return privateReply(i,'Please reopen the queue.')
  busy.add(id)
  try{
    if((await get('reports',id)).closed)return privateReply(i,'Already resolved.')
    if(action!=='dismiss'){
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
      await save('approved',dest,{answer,reference,discrepancy,version:item.version,at:Date.now(),report:id,alias:normalized})
      remember(map,normalized,dest)
    }
    await save('reports',id,{...item,closed:Date.now(),action})
    return i.update({...quiet,content:'Resolved. Run /rules review:True for the next report.',components:[],attachments:[]})
  }finally{busy.delete(id)}
}
export function rulesDesk(retrieve,format,logger,quickReplyMs){
  return async i=>{
    const command=i?.isChatInputCommand?.()&&i.commandName==='rules'
    const match=/^rd:(\w+):([a-f0-9-]{32,36})$/.exec(i?.customId||'')
    if(!command&&!match)return false
    try{
      if(match&&match[1]!=='ask'){await control(i,match[1],match[2]);return true}
      const its=command?i.options.getBoolean?.('its')!==false:match[2][0]==='1'
      const lang=(command?i.options.getString('language'):match[2][1]==='1'?'es':'en')==='es'?'es':'en'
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
        const pending=(version,models,ask)=>pendingAnswer({key,version,models,lang,its,guild:i.guildId},ask)
        const result=await retrieve({question,its,lang,prior,pending,cacheScope:i.guildId})
        const answer=String(result.deepSeek?.answer||result.limitation||'No reliable answer available.').replace(/\bC\d{4}\b/g,'').trim()
        const profile=format(result).embeds[0].fields.find(f=>f.name==='OFFICIAL ARMY PROFILE')?.value
        const record={id:randomUUID(),guild:i.guildId,at:Date.now(),its,lang,key,version:result.deskVersion,result,answer,profile}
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

export async function webRuling(retrieve,{question,its,guild,ai,notify}) {
  const key=scope(guild,its,question)
  const prior=await approvedFor(guild,its,question,key)
  const pending=async(version,models,ask)=>{
    notify()
    if(!ai)return {needsAI:true}
    return pendingAnswer({key,version,models,lang:'en',its,guild},ask)
  }
  const r=await retrieve({question,its,lang:'en',prior,pending,cacheScope:guild})
  if(r.needsAI)return {needsAI:true}
  const issue=!r.deepSeek?.answer && rulingIssue(r)
  return {title:issue?.[0]||badge(r),answer:(issue?.[1]||r.deepSeek?.answer||'No verified ruling was found. Ask your tournament organizer.').replace(/Use Report Error/g,'Use Report Error in Discord'),
    sources:[r.reference,r.discrepancy,...(r.deepSeek?.sources||[]).map(s=>[s.title,s.version,s.section,s.page,s.url].filter(Boolean).join(' · '))].filter(Boolean)}
}
