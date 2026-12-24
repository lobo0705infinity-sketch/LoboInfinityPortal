import assert from 'node:assert/strict'
import { mkdtemp,rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { queue,parseDraft,payload,attachmentsFor,isPdf } from '../bot/announcements.mjs'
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
 // PDFs retain their filename, mixed image/PDF announcements are silent by default,
 // and invalid or oversized files never reach channel.send().
 const pdf=Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n')
 const png=Buffer.from('89504e470d0a1a0a','hex')
 assert.equal(isPdf(pdf),true)
 assert.equal(isPdf(Buffer.from('%PDF-1.4\ntruncated')),false)
 const item=(id,name,contentType,size,url='https://cdn.discordapp.com/attachments/test/'+id)=>({id,name,contentType,size,url})
 const pdfItem=item('pdf','Lobo-Portal-Registration-Guide.pdf','application/pdf',pdf.length)
 const pngItem=item('png','preview.png','image/png',png.length)
 globalThis.fetch=async url=>new Response(url.endsWith('/pdf')?pdf:png)
 let mixed=await attachmentsFor({attachments:new Map([['pdf',pdfItem],['png',pngItem]])})
 assert.equal(mixed[0].name,'Lobo-Portal-Registration-Guide.pdf')
 assert.deepEqual(mixed[0].attachment,pdf)
 assert.equal(mixed[1].name,'image-2.png')
 const before=out.length
 c=await add('!announce '+id+'\nPDF guide','owner',new Map([['pdf',pdfItem],['png',pngItem]]))
 assert.match(receipts.at(-1),/2 attachments/)
 await add('!send '+c)
 assert.equal(out.length,before+1)
 assert.equal(out.at(-1).flags,4096)
 assert.deepEqual(out.at(-1).allowedMentions.parse,[])
 assert.deepEqual(out.at(-1).files[0].attachment,pdf)
 tick=restart()
 await tick()
 assert.equal(out.length,before+1)
 globalThis.fetch=async()=>new Response(png)
 c=await add('!announce '+id+'\nFake PDF','owner',new Map([['pdf',pdfItem]]))
 await add('!send '+c)
 assert.equal(out.length,before+1)
 assert.match(receipts.at(-1),/Expected PNG/)
 await assert.rejects(attachmentsFor({attachments:new Map([['bad',item('bad','bad.pdf','application/pdf',11*1024*1024)]])}),/Invalid attachment/)
 await assert.rejects(attachmentsFor({attachments:new Map([['bad',item('bad','bad.pdf','application/pdf',16,'https://example.com/bad.pdf')]])}),/Invalid attachment/)
 globalThis.fetch=async()=>new Response(Buffer.from('%PDF-1.4\ntruncated'))
 await assert.rejects(attachmentsFor({attachments:new Map([['pdf',pdfItem]])}),/Expected PNG/)
 globalThis.fetch=async()=>new Response(pdf,{headers:{'content-length':String(11*1024*1024)}})
 await assert.rejects(attachmentsFor({attachments:new Map([['pdf',pdfItem]])}),/over 10 MB/)
 globalThis.fetch=original
 crash=true
 c=await add(draft+' network')
 await add('!send '+c)
 crash=false
 tick=restart()
 await tick()
 assert.equal(out.length,7)
 assert.match(receipts.at(-1),/lost response/)
 assert.throws(()=>parseDraft({content:'!announce invalid\nbody',attachments:new Map()}))
 console.log('PASS: private approvals, permission checks, duplicate prevention, restarts, schedules, DMs, mixed images and PDFs, invalid attachment rejection, cancellation, partial failure and ping controls')
}finally{await rm(root,{recursive:true,force:true})}
