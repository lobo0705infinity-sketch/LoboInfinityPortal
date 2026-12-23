import assert from 'node:assert/strict'
import { mkdtemp,rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { queue,parseDraft,payload } from '../bot/announcements.mjs'
const root=await mkdtemp(join(tmpdir(),'llh-test-'))
const id='123456789123456789',id2='223456789123456789'
let now=Date.now(),n=0,denied='',crash=false
const commands=new Map(),out=[],receipts=[],byId=new Map()
const dm={id:'dm',send:async p=>{assert.equal(p.flags,4096);receipts.push(p.content)},messages:{fetch:async q=>q.message?commands.get(q.message):commands}}
const channel=i=>({name:'test',type:0,guildId:i,guild:{name:'server',roles:{fetch:async()=>{}},members:{fetchMe:async()=>({})}},
 permissionsFor:()=>({has:k=>!(i===id2&&k===denied)}),
 send:async p=>{
   out.push(p)
   if(crash) throw new Error('lost response')
   const m={id:String(out.length),url:'https://discord.com/channels/'+i+'/'+out.length,author:{id:'bot'},attachments:new Map(p.files.map((f,k)=>[k,f])),content:p.content,flags:{bitfield:p.flags},mentions:{everyone:false,roles:new Map(),users:new Map()}}
   byId.set(m.id,m);return m
 },messages:{fetch:async q=>byId.get(q.message)}})
const client={user:{id:'bot'},channels:{fetch:async i=>channel(i)},users:{fetch:async i=>({id:i,username:'test',createDM:async()=>channel(i)})}}
const restart=()=>queue(client,dm,'owner',root,()=>now)
let tick=restart()
const add=async(content,author='owner',attachments=new Map())=>{
 const key=String(++n)
 commands.set(key,{author:{id:author},channelId:'dm',content,createdTimestamp:++now,id:key,attachments})
 await tick()
 return receipts.at(-1)?.split(' ').at(-1)
}
try{
 await add('!announce '+id+'\nforged','other')
 assert.equal(receipts.length,0)
 const draft='!announce '+id+' '+id2+'\nTest @everyone'
 let c=await add(draft)
 assert.equal(out.length,0)
 await add('!send '+c,'other')
 assert.equal(out.length,0)
 await add('!send '+c)
 assert.equal(out.length,2)
 assert.equal(out[0].flags,4096)
 assert.deepEqual(out[0].allowedMentions.parse,[])
 assert.match(receipts.at(-1),/delivered/)
 tick=restart()
 await tick()
 await add('!send '+c)
 await add('!send '+await add(draft))
 assert.equal(out.length,2)
 c=await add(draft+' 2')
 denied='SendMessages'
 await add('!send '+c)
 assert.match(receipts.at(-1),/Missing SendMessages/)
 assert.equal(out.length,2)
 denied=''
 c=await add('!announce '+id+' ping=everyone\n@everyone test')
 await add('!send '+c)
 assert.equal(out.length,2)
 await add('!ping '+c)
 assert.deepEqual(out.at(-1).allowedMentions.parse,['everyone'])
 assert.throws(()=>payload({body:'@here @everyone',ping:'everyone'},[]))
 const when=new Date(now+90000).toISOString().replace(/\.\d+Z/,'Z')
 const scheduled='!announce dm:'+id+' at='+when+'\nLater'
 c=await add(scheduled)
 await add('!send '+c)
 const cancelled=await add(scheduled+' cancel')
 await add('!send '+cancelled)
 await add('!cancel '+cancelled)
 assert.equal(out.length,3)
 now+=91000
 tick=restart()
 await tick()
 assert.equal(out.length,4)
 assert.equal(out.at(-1).content,'Later')
 c=await add(draft+' changed')
 commands.get(String(n)).editedTimestamp=now
 await add('!send '+c)
 assert.equal(out.length,4)
 const original=globalThis.fetch
 globalThis.fetch=async()=>new Response(Buffer.from('89504e470d0a1a0a','hex'))
 c=await add('!announce '+id+'\nPictures','owner',new Map(Array.from({length:8},(_,i)=>[i,{id:String(i),url:'https://cdn.discordapp.com/attachments/test/'+i,size:8}])))
 await add('!send '+c)
 globalThis.fetch=original
 assert.equal(out.at(-1).files.length,8)
 crash=true
 c=await add(draft+' network')
 await add('!send '+c)
 crash=false
 tick=restart()
 await tick()
 assert.equal(out.length,6)
 assert.match(receipts.at(-1),/lost response/)
 assert.throws(()=>parseDraft({content:'!announce invalid\nbody',attachments:new Map()}))
 console.log('PASS: private approvals, permission checks, duplicate prevention, restarts, schedules, DMs, images, cancellation, partial failure and ping controls')
}finally{await rm(root,{recursive:true,force:true})}
