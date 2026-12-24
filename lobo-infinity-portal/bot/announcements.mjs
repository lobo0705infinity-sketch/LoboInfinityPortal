import { createHash, randomBytes, createDecipheriv } from 'node:crypto'
import { mkdir, readFile, writeFile, rename, open, readdir } from 'node:fs/promises'
import { join } from 'node:path'

const minute = 60000
const MAX_ATTACHMENT_BYTES = 10*1024*1024
const silent = { flags:4096, allowedMentions:{parse:[],users:[],roles:[],repliedUser:false} }
const hash = x => createHash('sha256').update(JSON.stringify(x)).digest('hex')
const help = [
  'DM me !announce followed by one or more space-separated channel IDs, Discord channel links or dm:USER_ID. Start the message body on the next line. Attach up to 10 images or PDFs (10 MB each).',
  'Optional first-line settings: at=2027-01-11T09:00:00-05:00 or ping=everyone, ping=here, ping=user:ID, ping=role:ID. Include the matching mention in the body for a ping.',
  'Use the confirmation from my preview within 10 minutes. !status CODE checks a job, !cancel CODE cancels a pending job. Keep the draft DM unchanged until delivery.'
].join('\n')
function requireOK(ok, reason) { if (!ok) throw new Error(reason) }
export function parseDraft(m) {
  const [header,...lines]=m.content.split('\n')
  const body=lines.join('\n').trim(), targets=[]
  let at=0, ping=''
  for(const item of header.trim().split(/\s+/).slice(1)){
    if(item.startsWith('at=')){
      const date=item.slice(3)
      requireOK(!at && /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?(Z|[+-]\d\d:\d\d)$/.test(date) && Date.parse(date)>0,'Use an ISO date with a time zone.')
      at=Date.parse(date)
    } else if(item.startsWith('ping=')){
      requireOK(!ping && /^ping=(everyone|here|(role|user):\d{17,20})$/.test(item),'Invalid ping setting.')
      ping=item.slice(5)
    } else {
      const link=item.match(/^https:\/\/discord\.com\/channels\/(\d{17,20})\/(\d{17,20})\/?$/)
      const id=link?.[2]||item
      requireOK(/^(dm:)?\d{17,20}$/.test(id) && !targets.some(t=>t.id===id),'Invalid or repeated destination.')
      targets.push({id,guild:link?.[1]})
    }
  }
  // Keep the existing signature field for drafts queued by the image-only release.
  const images=[...m.attachments.values()].map(a=>a.id)
  requireOK(body && body.length<=2000 && targets.length && targets.length<=8 && images.length<=10,'Provide 1–8 destinations and a message on the next line.')
  const data={body,targets,at,ping,images}
  return {...data,signature:hash(data)}
}
async function resolveTarget(client,t,draft) {
  if(t.id.startsWith('dm:')){
    requireOK(!draft.ping,'DMs are silent only.')
    const user=await client.users.fetch(t.id.slice(3))
    requireOK(!user.bot,'Cannot send to bots.')
    return {label:'DM '+user.username+' ('+user.id+')',user}
  }
  const channel=await client.channels.fetch(t.id,{force:true})
  requireOK(channel && [0,5].includes(channel.type) && (!t.guild||t.guild===channel.guildId),'Expected a Discord server text or announcement channel.')
  const guild=channel.guild
  await guild.roles.fetch()
  const me=await guild.members.fetchMe({force:true})
  const p=channel.permissionsFor(me)
  const needed=['ViewChannel','SendMessages','ReadMessageHistory']
  if(draft.images.length) needed.push('AttachFiles')
  if(/https?:\/\//.test(draft.body)) needed.push('EmbedLinks')
  if(draft.ping && !draft.ping.startsWith('user:')) needed.push('MentionEveryone')
  const missing=needed.filter(k=>!p?.has(k))
  requireOK(!missing.length,'Missing '+missing.join(', ')+' in '+t.id)
  if(draft.ping.startsWith('role:')) requireOK(guild.roles.cache.has(draft.ping.slice(5)) && draft.ping.slice(5)!==guild.id,'Invalid role.')
  if(draft.ping.startsWith('user:')) await guild.members.fetch(draft.ping.slice(5))
  return {label:guild.name+' / #'+channel.name+' ('+t.id+')',channel}
}
export function payload(d,files) {
  if(!d.ping) return {...silent,content:d.body,files}
  const [kind,id]=d.ping.split(':')
  const tag=id?'<@'+(kind==='role'?'&':'')+id+'>':'@'+kind
  const mentions=d.body.match(/@everyone|@here|<@[!&]?\d+>/g)||[]
  requireOK(mentions.length===1 && mentions[0]===tag,'Include exactly the selected mention in the message.')
  return {content:d.body,files,allowedMentions:{parse:id?[]:['everyone'],roles:kind==='role'?[id]:[],users:kind==='user'?[id]:[],repliedUser:false}}
}
// A PDF is never executed or rendered by LLH. Validate bytes before forwarding.
export function isPdf(attachment) {
  if(!Buffer.isBuffer(attachment) || attachment.length > MAX_ATTACHMENT_BYTES) return false
  return /^%PDF-(?:1\.[0-7]|2\.0)(?:[\r\n])/.test(attachment.subarray(0,16).toString('ascii')) &&
    /%%EOF[\x00\t\r\n\f ]*$/.test(attachment.subarray(-1024).toString('latin1'))
}
function pdfName(original,index,used) {
  const leaf = String(original || '').split(/[\\/]/).pop()
  const safe = leaf.replace(/[^a-zA-Z0-9_.-]/g,'_').replace(/^\.+/,'').slice(0,120)
  let name = safe && /\.pdf$/i.test(safe) ? safe.slice(0,-4)+'.pdf' : 'document-'+index+'.pdf'
  if(used.has(name.toLowerCase())) name='document-'+index+'.pdf'
  while(used.has(name.toLowerCase())) name='document-'+index+'-'+name
  return name
}
async function boundedBytes(response) {
  const size = Number(response.headers.get('content-length')||0)
  requireOK(size<=MAX_ATTACHMENT_BYTES,'Attachment over 10 MB.')
  requireOK(response.body,'Attachment download failed.')
  const reader=response.body.getReader(), parts=[]
  let total=0
  try {
    while(true) {
      const {done,value}=await reader.read()
      if(done) break
      total+=value.byteLength
      requireOK(total<=MAX_ATTACHMENT_BYTES,'Attachment over 10 MB.')
      parts.push(Buffer.from(value))
    }
  } finally {
    await reader.cancel().catch(()=>{})
    reader.releaseLock()
  }
  return Buffer.concat(parts,total)
}
export async function attachmentsFor(m) {
  const files=[], used=new Set()
  for(const a of m.attachments.values()){
    requireOK(/^https:\/\/cdn\.discordapp\.com\/attachments\//.test(a.url) && Number.isFinite(a.size) && a.size>0 && a.size<=MAX_ATTACHMENT_BYTES,'Invalid attachment or over 10 MB.')
    const r=await fetch(a.url,{redirect:'error',signal:AbortSignal.timeout(30000)})
    requireOK(r.ok,'Attachment download failed.')
    const attachment=await boundedBytes(r)
    const h=attachment.subarray(0,12).toString('hex')
    const ext=h.startsWith('89504e470d0a1a0a')?'png':h.startsWith('ffd8ff')?'jpg':h.startsWith('47494638')?'gif':h.startsWith('52494646')&&h.endsWith('57454250')?'webp':''
    const declaredPdf = /\.pdf$/i.test(String(a.name || '')) || /^application\/pdf(?:;|$)/i.test(String(a.contentType||''))
    const pdf = isPdf(attachment)
    requireOK(declaredPdf ? pdf : (pdf || !!ext),'Expected PNG, JPEG, GIF, WebP or PDF under 10 MB.')
    const name=pdf ? pdfName(a.name,files.length+1,used) : 'image-'+(files.length+1)+'.'+ext
    used.add(name.toLowerCase())
    files.push({attachment,name})
  }
  return files
}
async function read(path) {
  try { return JSON.parse(await readFile(path,'utf8')) } catch(e){if(e.code!=='ENOENT') throw e}
}
async function save(path,data) {
  const tmp=path+'.'+randomBytes(8).toString('hex')
  await writeFile(tmp,JSON.stringify(data),{mode:0o600})
  await rename(tmp,path)
}
async function claim(path) {
  try { const f=await open(path,'wx',0o600); await f.close(); return true }
  catch(e){if(e.code==='EEXIST') return false; throw e}
}
const describe=e=>e.code?'Error '+e.code:String(e.message).replace(/https?:\S+/g,'[link]').slice(0,200)
export function queue(client,dm,owner,root,now=Date.now) {
  const db=join(root,'jobs.json')
  const reply=content=>dm.send({...silent,content:content.slice(0,1990)})
  const status=j=>[j.code+' '+j.state,j.at?new Date(j.at).toISOString():'',...j.results].filter(Boolean).join('\n')
  async function handle(m,jobs){
    const [op,code,...extra]=m.content.trim().split(/\s+/)
    if(op==='!announce'){
      if(m.content.trim()===op) return reply(help)
      const d=parseDraft(m)
      requireOK(!d.at || d.at>now(),'Choose a future time.')
      payload(d,[])
      const labels=[]
      for(const t of d.targets) labels.push((await resolveTarget(client,t,d)).label)
      const j={code:randomBytes(8).toString('hex'),source:m.id,signature:d.signature,at:d.at,ping:d.ping,created:now(),state:'preview',results:[]}
      jobs[j.code]=j
      await save(db,jobs)
      return reply(['Preview for draft '+m.id,...labels,d.at?new Date(d.at).toISOString():'On confirmation',d.images.length+' attachments · '+(d.ping?'PING '+d.ping:'Silent, mentions disabled'),d.body.slice(0,400),'Confirm within 10 minutes with '+(d.ping?'!ping ':'!send ')+j.code].join('\n'))
    }
    requireOK(/^[a-f0-9]{16}$/.test(code)&&!extra.length&&Object.hasOwn(jobs,code),'Unknown code.')
    const j=jobs[code]
    if(op==='!status') return reply(status(j))
    if(op==='!cancel' && ['preview','queued'].includes(j.state)) j.state='cancelled'
    else {
      requireOK(j.state==='preview' && now()-j.created<10*minute,'Expired or already processed. Check !status '+code)
      requireOK(op===(j.ping?'!ping':'!send'),'Wrong confirmation type.')
      requireOK(!j.at || j.at>now(),'Schedule has passed.')
      requireOK(!Object.values(jobs).some(x=>x!==j && x.signature===j.signature && (x.state==='queued'||(x.started && now()-x.started<60*minute))),'Duplicate announcement blocked.')
      j.state='queued'
    }
    await save(db,jobs)
    if(j.state!=='queued'||j.at) await reply(status(j))
  }
  async function deliver(j,jobs){
    j.started=now()
    j.state='interrupted — check Discord before retrying'
    await save(db,jobs)
    try{
      requireOK(!j.at||now()-j.at<15*minute,'Scheduled delivery missed by 15 minutes or more.')
      const source=await dm.messages.fetch({message:j.source,force:true,cache:false})
      requireOK(source.author.id===owner&&!source.editedTimestamp,'Draft changed.')
      const d=parseDraft(source)
      requireOK(d.signature===j.signature,'Draft changed.')
      const targets=[]
      for(const t of d.targets) targets.push(await resolveTarget(client,t,d))
      const files=await attachmentsFor(source)
      for(const [i,t] of targets.entries()){
        const channel=t.channel||await t.user.createDM()
        const nonce=hash([j.source,i]).slice(0,24)
        requireOK(await claim(join(root,'sent-'+nonce)),'Already attempted. Check Discord.')
        const message=await channel.send({...payload(d,files),nonce,enforceNonce:true})
        j.results.push(message.url)
        await save(db,jobs)
        const v=await channel.messages.fetch({message:message.id,force:true})
        requireOK(v.author.id===client.user.id && v.content===d.body && v.attachments.size===files.length,'Check the delivered message.')
        if(!d.ping) requireOK((v.flags.bitfield&4096)&&!v.mentions.everyone&&!v.mentions.roles.size&&!v.mentions.users.size,'Check silent delivery.')
      }
      j.state='delivered'
    }catch(e){j.state='stopped — '+describe(e)}
    await save(db,jobs)
    console.info('LLH announcements: result',j.code,j.results.length,j.state==='delivered')
    await reply(status(j))
  }
  return async()=>{
    const jobs=await read(db)||{}
    const recent=await dm.messages.fetch({limit:30,cache:false})
    const commands=[...recent.values()].filter(m=>m.author.id===owner && !m.author.bot && !m.editedTimestamp && m.channelId===dm.id && now()-m.createdTimestamp<5*minute && /^!(announce|send|ping|status|cancel)(\s|$)/.test(m.content))
    for(const m of commands.sort((a,b)=>a.createdTimestamp-b.createdTimestamp)){
      if(!await claim(join(root,'command-'+m.id))) continue
      try{await handle(m,jobs)}catch(e){await reply('Announcement: '+describe(e))}
    }
    for(const j of Object.values(jobs)) if(j.state==='queued' && j.at<=now()) await deliver(j,jobs)
  }
}

// One authorized announcement bundled with the PDF-support release. The file is
// encrypted in the repository and the short-lived key exists only in Railway.
const guideTarget={guild:'855561217280442438',id:'862064552232353842'}
const guideName='Lobo-Portal-Registration-Guide.pdf'
const guideHash='a01eec78bb1ec34e88825027ebe98a6c886f4085b810a635f8c33560c15d2b3d'
const guideSize=380647
const guideDeadline=Date.parse('2026-12-24T12:00:00Z')
const guideBody=`📢 **Lobo Infinity Portal — Registration Guide**

IGL players can now register for the Lobo Infinity Portal directly using their existing Discord account. **You do not need to join the Lobo Discord server, and regular registration no longer requires Commissioner approval.**

**How to register:**
1. Open https://lobo-infinity-portal.vercel.app/join
2. Sign in with Discord and authorize the Portal.
3. If prompted, enter your exact CorvuSphere player name and personal Corvus Belli player code (not an Army list code).
4. Select Register account. Your Discord account will be enrolled automatically.

Linking your Discord and ITS identity helps LLH deliver player-specific tournament announcements when your player profile is matched. Registration also gives you access to Portal tools such as Little Helper and Army Lab.

If a historical player profile cannot be matched securely, your Portal account is still enrolled; protected historical data and player-specific pairing mentions remain unavailable until the correct profile is linked.

The attached PDF includes step-by-step instructions for players with and without an existing Discord account.

**Important:** Portal registration is separate from IGL tournament registration. Register for the January Satellite and report your results through CorvuSphere as usual.

Welcome to the Lobo Infinity Portal!`
const sha256=bytes=>createHash('sha256').update(bytes).digest('hex')
export async function deliverRegistrationGuideOnce(client,root,{
  key=process.env.IGL_REG_GUIDE_20261223_KEY,now=Date.now(),
  encrypted=()=>readFile(new URL('./assets/portal-registration-guide-20261223.aesgcm',import.meta.url))
}={}) {
  if(!key || now>=guideDeadline) return null
  requireOK(/^[a-f0-9]{64}$/.test(key),'Invalid guide key.')
  await mkdir(root,{recursive:true,mode:0o700})
  const {channel}=await resolveTarget(client,guideTarget,{images:['guide'],body:guideBody,ping:''})
  requireOK(channel.id===guideTarget.id && channel.guildId===guideTarget.guild && channel.type===5 && channel.name==='other-announcement','Unexpected guide destination.')
  const bytes=await encrypted()
  requireOK(bytes.length===guideSize+28,'Invalid guide package.')
  const decipher=createDecipheriv('aes-256-gcm',Buffer.from(key,'hex'),bytes.subarray(0,12))
  decipher.setAuthTag(bytes.subarray(-16))
  const attachment=Buffer.concat([decipher.update(bytes.subarray(12,-16)),decipher.final()])
  requireOK(isPdf(attachment)&&attachment.length===guideSize&&sha256(attachment)===guideHash,'Guide PDF does not match approved file.')
  const history=await channel.messages.fetch({limit:100,cache:false})
  const existing=[...history.values()].find(m=>m.author?.id===client.user.id&&m.content===guideBody)
  const nonce=hash(['igl-registration-guide-20261223',guideHash]).slice(0,24)
  if(!existing) requireOK(await claim(join(root,'sent-'+nonce)),'Guide already attempted; inspect Discord before retrying.')
  const sent=existing || await channel.send({...payload({ping:'',body:guideBody},[{attachment,name:guideName}]),nonce,enforceNonce:true})
  const check=await channel.messages.fetch({message:sent.id,force:true})
  requireOK(check.author.id===client.user.id && check.content===guideBody && check.attachments.size===1,'Guide message verification failed.')
  requireOK((check.flags.bitfield&4096) && !check.mentions.everyone && !check.mentions.roles.size && !check.mentions.users.size,'Guide silence verification failed.')
  const [actual]=await attachmentsFor(check)
  requireOK(actual.name===guideName && actual.attachment.length===guideSize && sha256(actual.attachment)===guideHash,'Guide attachment verification failed.')
  console.info('IGL registration guide verified',check.id,check.url,guideName,guideSize,guideHash)
  return check.url
}

// Pin the immutable author of Lobo's verified Dec 23 General post.
// No username matching, delegated server roles or public commands.
export async function startAnnouncements(client) {
  if(process.env.RAILWAY_SERVICE_ID!=='04ce92d9-6ecb-4e5c-8b36-b778a0032ca7' ||
     process.env.RAILWAY_ENVIRONMENT_ID!=='6d1b97c9-7a62-4000-ba40-2bffe73656e8') return
  const root='/data/llh-announcements'
  const announceGuide=()=>deliverRegistrationGuideOnce(client,root).catch(e=>console.error('IGL registration guide stopped',describe(e)))
  if(client.isReady()) void announceGuide()
  else client.once('clientReady',announceGuide)
  let tick,healthy=false
  async function poll(){
    try{
      if(!tick){
        await mkdir(root,{recursive:true,mode:0o700})
        const file=join(root,'owner.json')
        let owner=await read(file)
        if(!owner){
          const ch=await client.channels.fetch('855561217280442441')
          const post=await ch.messages.fetch('1585362484536283328')
          requireOK(ch.guildId==='855561217280442438' && post.id==='1585362484536283328' && !post.author.bot && !post.webhookId,'Owner verification failed.')
          owner=post.author.id
          await save(file,owner)
        }
        requireOK(/^\d{17,20}$/.test(owner),'Invalid owner.')
        const user=await client.users.fetch(owner)
        const dm=await user.createDM()
        requireOK(dm.type===1 && dm.recipientId===owner,'Owner DM unavailable.')
        tick=queue(client,dm,owner,root)
      }
      await tick()
      if(!healthy) console.info('LLH announcements: owner DM verified, queue running')
      healthy=true
    }catch(e){console.error('LLH announcements: poll failed',e.code||e.name);healthy=false;tick=null}
    setTimeout(poll,healthy?15000:60000).unref()
  }
  if(client.isReady()) void poll()
  else client.once('clientReady',poll)
}
