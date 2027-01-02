import assert from 'node:assert/strict'
import {mkdtemp,rm,mkdir,writeFile,readFile,readdir} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {rulesDesk,reviewGroups,connectReviewLookup,checkReview,webRuling} from '../bot/rules-desk.mjs'
const dir=await mkdtemp(join(tmpdir(),'llh-queue-'))
process.env.BOT_FEEDBACK_PATH=dir
const folder=join(dir,'rules-v1','reports')
const q='May I move at -3?'
const make=(i,question=q,opts={})=>({id:String(i).padStart(32,'0'),guild:'123456789012345678',lang:'en',its:true,
  key:'x',at:i,reported:i,auto:true,answer:'Old answer',result:{question,deepSeek:{answer:'Old answer',sources:[]}},...opts})
const a=make(1),b=make(2,'Question: MAY I   move at -3.',{auto:false,reason:'First report'})
const guild=a.guild
const save=r=>writeFile(join(folder,r.id+'.json'),JSON.stringify(r))
const read=async r=>JSON.parse(await readFile(join(folder,r.id+'.json'),'utf8'))
try{
  await mkdir(folder,{recursive:true})
  const records=[a,b,make(3,q,{test:true}),make(4,q,{guild:'other'}),make(5,q,{closed:1}),make(6,q,{origin:'fixture'})]
  const [group]=reviewGroups(records,guild)
  assert.equal(group.item.id,b.id)
  assert.equal(group.rows.length,2)
  assert.equal(reviewGroups([...records,make(7,'May I move at +3?'),make(8,q,{its:false}),make(9,q,{lang:'es'}),make(10,'May I not move at -3?')],guild).length,5)
  await Promise.all(records.map(save))
  let output
  const retrieve=async req=>({answerSource:'APPROVED_BENCHMARK',deepSeek:{answer:'Current answer'}})
  connectReviewLookup(retrieve)
  assert.equal((await checkReview(a)).same,false)
  assert.equal((await checkReview({...a,answer:'Current answer'})).same,true)
  const handler=rulesDesk(retrieve,()=>{},console,100)
  const capture=x=>output=x
  const call=(customId,user='owner')=>handler({commandName:'rules',isChatInputCommand:()=>!customId,customId,
    guildId:guild,user:{id:user},client:{application:{owner:{id:'owner'}}},options:{getBoolean:()=>true,getString:()=>null},
    deferReply:async p=>assert.equal(p.flags,64),editReply:capture,reply:capture,update:capture})
  await call(null,'player')
  assert.match(output.content,/owner/)
  await call()
  assert.match(output.content,/1 pending.*2 report/)
  assert.match(output.content,/Current ruling differs/)
  assert.match(output.files[0].attachment.toString(),/Report 2/)
  const [approve,,dismiss]=output.components[0].components
  assert.ok(approve.disabled)
  await call(approve.custom_id)
  assert.match(output.content,/different ruling/)
  const late=make(11)
  await save(late)
  await call(dismiss.custom_id)
  assert.equal((await read(b)).action,'dismiss')
  assert.equal((await read(a)).action,'merged')
  assert.ok(!(await read(late)).closed)
  assert.ok(!(await read(records[3])).closed)
  const before=await readdir(folder)
  await webRuling(async({pending})=>pending('test',{},async()=>({question:q,answerSource:'PENDING_OPENAI',deepSeek:{answer:'dev',sources:[{}]}})),{question:q,its:true,guild,ai:true,origin:'development',notify(){}})
  assert.deepEqual(await readdir(folder),before)
  console.log('LLH review checks passed: grouping, isolation, current answers, obsolete approvals, owner access, new arrivals and test exclusion')
}finally{await rm(dir,{recursive:true,force:true})}
