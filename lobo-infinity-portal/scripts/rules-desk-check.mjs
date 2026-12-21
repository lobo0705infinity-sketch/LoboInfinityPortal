import assert from 'node:assert/strict'
import { mkdtemp,rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRulesInteractionHandler, retrieveRulesReference } from '../bot/rules-command.mjs'
const temp=await mkdtemp(join(tmpdir(),'rules-test-'))
process.env.BOT_FEEDBACK_PATH=temp
const question='Does Mimetism turn off when a model becomes Unconscious?'
const handler=createRulesInteractionHandler()
const result=async({customId,user='player',guild='test',review=false,its=true,lang='en',fields={},q=question}={})=>{
  let output
  const receive=p=>{output=p}
  await handler({user:{id:user},guildId:guild,client:{application:{fetch:async()=>({owner:{id:'owner'}})}},
    commandName:'rules',isChatInputCommand:()=>!customId,customId,
    options:{getString:k=>k==='question'?q:lang,getBoolean:k=>k==='review'?review:its},
    fields:{getTextInputValue:k=>fields[k]},deferReply:async()=>{},reply:receive,editReply:receive,update:receive,showModal:receive})
  assert.ok(output)
  return output
}
const action=(p,index)=>p.components[0].components[index].custom_id
try{
  for(const its of [true,false]){
    for(const question of ['Can I be engaged with a turret','Can you be engaged with an Armed Turret?']){
      let calls=0
      const r=await retrieveRulesReference({question,its,deepSeek:async()=>{calls++;throw Error('unexpected provider call')}})
      assert.equal(calls,0)
      assert.equal(r.benchmark.id,'armed-turret-engaged')
      assert.equal(r.deepSeek.conclusion,'NO')
    }
  }
  const prompt=await result({q:null})
  const a=await result({customId:prompt.custom_id,fields:{question}})
  assert.match(a.embeds[0].title,/Verified/)
  assert.match(a.embeds[0].footer.text,/agree/)
  assert.match((await result({lang:'es'})).embeds[0].description,/Mimetismo/)
  assert.match((await result({customId:action(a,0)})).content,/172/)
  assert.match((await result({customId:action(a,1)})).content,/Automatic/)
  const modal=await result({customId:action(a,2)})
  assert.equal((await result({customId:modal.custom_id,fields:{reason:'test'}})).flags,64)
  assert.match((await result({review:true})).content,/owner/)
  const queue=await result({review:true,user:'owner'})
  const fix=await result({customId:action(queue,1),user:'owner'})
  assert.match((await result({customId:fix.custom_id})).content,/owner/)
  assert.match((await result({customId:fix.custom_id,user:'owner',guild:'other'})).content,/expired/)
  await result({customId:fix.custom_id,user:'owner',fields:{answer:'Corrected test',reference:'Test p. 1'}})
  assert.match((await result()).embeds[0].description,/Corrected test/)
  for(const opts of [{its:false},{guild:'other'}])assert.doesNotMatch((await result(opts)).embeds[0].description,/Corrected test/)
  assert.match((await result({review:true,user:'owner'})).content,/No pending/)
  const deepSeek=async({corpus})=>{
    assert.ok(!corpus.chunks.some(c=>c.sourceId.startsWith('its-')))
    return {status:'test'}
  }
  assert.equal((await retrieveRulesReference({question:'unmatched purple asteroids',its:false,deepSeek})).status,'test')
  console.log('PASS rules UI, EN/ES, owner isolation, correction override, ITS filtering')
}finally{await rm(temp,{recursive:true,force:true})}
