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
  for(const its of [true,false]){
    for(const [q,id] of [['Can you declare Alert while in engaged because engaged limits skill use to "Troopers in this state can only declare Berserk, CC Attack, Dodge, Idle, Reset, and Skills that specify that they can be used in Close Combat or in Engaged State."','declaration'],['can you use the no wound incapacitation skill while engaged because "Troopers in this state can only declare Berserk, CC Attack, Dodge, Idle, Reset, and Skills that specify that they can be used in Close Combat or in Engaged State."','nwi'],['Can you use automatic skills while engaged?','automatic'],['Can a model in the engaged state use the Alert aro','declaration'],['Can an engaged trooper use Alert! as an ARO?', 'declaration'],['Can I declare the Alert ARO while engaged?', 'declaration'],['Can a model in engaged state declare alert','declaration'],['Can a model in the engaged state declare Alert!?','declaration'],['can a model who is in the engaged state change facing after being targetted by an attack','facing'],['Can an engaged trooper use Alert?','facing']]){
      const r=await retrieveRulesReference({question:q,its,deepSeek:async()=>{throw Error('unexpected provider call')}})
      assert.equal(r.benchmark?.id,'engaged-alert-'+id)
      assert.equal(r.deepSeek.sources.length,2)
      assert.match((await result({q,its})).embeds[0].title,/interpretation/i)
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
  const q='Can a model Dodge through a doorway in a blue building?'
  const saved=globalThis.fetch
  let calls=0
  process.env.OPENAI_API_KEY='mock-only'
  globalThis.fetch=async(url,opts)=>{
    calls++
    assert.equal(url,'https://api.openai.com/v1/chat/completions')
    const body=JSON.parse(opts.body)
    assert.equal(body.model,'gpt-5.4-mini')
    const citationIds=[body.messages[0].content.match(/"id":"(C\d{4})"/)[1]]
    const content=JSON.stringify({questionMeaning:q,questionType:'BINARY',conclusion:'YES',answer:'Yes. Mock response.',certainty:'EXPLICIT RULES ANSWER',practicalResult:'Mock',requestedOutcomeApplies:true,assumptions:[],materialAmbiguities:[],citationIds,requirementChecks:[{requirement:'mock',satisfied:true,explanation:'mock',citationIds}]})
    return Response.json({usage:{prompt_tokens:200,completion_tokens:80},choices:[{finish_reason:'stop',message:{content}}]})
  }
  try{
    assert.match((await result({q:'Can I be engaged with a turret'})).embeds[0].title,/Verified/)
    assert.equal(calls,0)
    const replies=await Promise.all([result({q}),result({q})])
    assert.match(replies[0].embeds[0].title,/Pending/,JSON.stringify(replies[0]).slice(0,250))
    assert.equal(calls,1)
    delete process.env.OPENAI_API_KEY
    assert.match((await result({q})).embeds[0].description,/Mock response/)
    const candidate=await result({review:true,user:'owner'})
    assert.match(candidate.content,/1 pending/)
    await result({customId:action(candidate,0),user:'owner'})
    assert.match((await result({q})).embeds[0].title,/Commissioner/)
    assert.match((await result({q,its:false})).embeds[0].description,/not configured/)
    assert.equal(calls,1)
    process.env.OPENAI_API_KEY='mock-only'
    for(const [code,reason] of [['credit_balance_exhausted',/no API credits/],['insufficient_quota',/quota/],['rate_limit_exceeded',/rate limit/],['private-error',/type unavailable/]]){
      globalThis.fetch=async()=>Response.json({error:{code,message:'sensitive detail'}},{status:429})
      const msg=(await result({q,its:false})).embeds[0].description
      assert.match(msg,reason)
      assert.doesNotMatch(msg,/private-error|sensitive detail/)
    }
    for(const [content,reason] of [['bad JSON',/formatting/],['{"conclusion":"UNRESOLVED"}',/did not resolve/]]){
      globalThis.fetch=async()=>Response.json({choices:[{finish_reason:'stop',message:{content}}]})
      const reply=await result({q,its:false})
      assert.match(reply.embeds[0].title,/unresolved|Incomplete/)
      assert.deepEqual(reply.components[0].components.map(b=>b.label),['Report Error'])
      assert.match(reply.embeds[0].description,reason)
    }
    const rejected={questionMeaning:q,questionType:'BINARY',materialAmbiguities:[],assumptions:[],requirementChecks:[{}],practicalResult:'test',answer:'Yes. Secret text.',conclusion:'YES',certainty:'EXPLICIT RULES ANSWER',citationIds:['C0000']}
    globalThis.fetch=async()=>Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify(rejected)}}]})
    const bad=await result({q,its:false})
    assert.match(bad.embeds[0].title,/invalid sources/)
    assert.doesNotMatch(bad.embeds[0].description,/Secret text/)
    console.log('PASS OpenAI fallback, pending reuse, approval, ITS isolation')
  }finally{globalThis.fetch=saved}
}finally{await rm(temp,{recursive:true,force:true})}
