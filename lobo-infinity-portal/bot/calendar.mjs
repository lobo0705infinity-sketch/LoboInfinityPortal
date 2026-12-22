import {readFile,writeFile,rename} from 'node:fs/promises'
import {join} from 'node:path'
import {timingSafeEqual} from 'node:crypto'
const ids='league2 igl1 aurora olympics league3 igl2 league4 roulette top40'.split(' ')
const date=s=>typeof s==='string'&&/^202[67]-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().startsWith(s)
export function validate(items){
 if(!Array.isArray(items)||items.length!==ids.length||new Set(items.map(e=>e.id)).size!==ids.length)throw Error()
 return items.map(({id,start,end,opens,closes,status,image,announce,message,reminders})=>{
  if(!ids.includes(id)||!date(start)||!date(end)||start>end||typeof reminders!=='boolean'||
    !['Provisional','Confirmed','Postponed','Cancelled'].includes(status)||
    typeof image!=='string'||!/^[-\w]+\.(webp|png|jpg)$/.test(image)||
    typeof message!=='string'||message.length>1000||
    ![opens,closes,announce].every(s=>s===''||date(s))||
    (!!opens!==!!closes)||opens>closes||!!announce!==!!message.trim())throw Error()
  return {id,start,end,opens,closes,status,image,announce,message,reminders}
 })
}
export function due(events,day){
 const out=[]
 for(const e of events){
  const add=(type,d,text)=>{if(d===day)out.push({key:[e.id,type,d].join('/'),text})}
  add('announcement',e.announce,e.message)
  if(!e.reminders||e.status!=='Confirmed')continue
  add('start',e.start,'Play begins today.')
  if(!e.opens)continue
  add('open',e.opens,'Registration opens today.')
  for(const n of [7,1]){
   const d=new Date(Date.parse(e.closes)-86400000*n).toISOString().slice(0,10)
   if(d>=e.opens)add('close'+n,d,'Registration closes in '+n+(n===1?' day.':' days.'))
  }
 }
 return out
}
let queue=Promise.resolve()
const serial=fn=>{const next=queue.then(fn);queue=next.catch(()=>{});return next}
const file=()=>join(process.env.RAILWAY_VOLUME_MOUNT_PATH,'event-calendar-2027.json')
async function load(){
 try{return JSON.parse(await readFile(file(),'utf8'))}catch(err){if(err.code!=='ENOENT')throw err;return {revision:0,events:[],sent:{}}}
}
async function save(data){
 await writeFile(file()+'.tmp',JSON.stringify(data),{mode:0o600})
 await rename(file()+'.tmp',file())
}
export async function handle(req,res){
 const send=(status,data)=>{res.writeHead(status);res.end(JSON.stringify(data))}
 const key=process.env.ARMY_INTELLIGENCE_WORKER_TOKEN?.trim()
 const a=Buffer.from(req.headers.authorization||''),b=Buffer.from('Bearer '+key)
 if(!key||a.length!==b.length||!timingSafeEqual(a,b))return send(403,{})
 let body=''
 for await(const chunk of req.setEncoding('utf8')){body+=chunk;if(body.length>32000)return send(413,{})}
 return serial(async()=>{
  const data=await load()
  if(req.method==='POST'){
   let input,events
   try{input=JSON.parse(body);events=validate(input.events)}catch{return send(400,{})}
   if(input.revision!==data.revision)return send(409,{})
   data.events=events;data.revision++
   await save(data)
  }else if(req.method!=='GET')return send(405,{})
  send(200,{revision:data.revision,events:data.events.map(({message,announce,reminders,...e})=>req.headers['x-editor']==='1'?{...e,message,announce,reminders}:e)})
 })
}
const names=['Lobo League S2','January IGL','Aurora VII','Infinity Olympics','Lobo League S3','July IGL','Lobo League S4','Army Roulette','Top 40']
export async function tick(guild,now=new Date()){
 const channelId=process.env.EVENT_CALENDAR_CHANNEL_ID
 if(!channelId||process.env.EVENT_CALENDAR_SEND!=='true')return
 const parts=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/New_York',dateStyle:'short',timeStyle:'short'}).format(now)
 if(parts.slice(11,13)<'09')return
 return serial(async()=>{
  const data=await load()
  for(const {key,text} of due(data.events,parts.slice(0,10))){
   if(data.sent[key])continue
   const channel=await guild.channels.fetch(channelId)
   if(channel?.name!=='event-calendar'||channel.guildId!==guild.id||channel.permissionsFor(guild.roles.everyone).has('SendMessages'))throw Error()
   const content='**'+names[ids.indexOf(key.split('/')[0])]+'** · '+text+'\nhttps://lobo-infinity-portal.vercel.app/calendar'
   const post=await channel.send({content,allowedMentions:{parse:[]}})
   data.sent[key]=post.id;await save(data)
  }
 })
}
