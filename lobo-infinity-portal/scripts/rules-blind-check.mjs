import assert from 'node:assert/strict'
import {rulesDesk} from '../bot/rules-desk.mjs'
import {clarifyAutomatic,withAutomaticRules,missesAutomaticEffect} from '../bot/rules-automatic.mjs'
import {loadProductionRulesCorpus} from '../bot/infinity-rules-service.mjs'
import {buildRulesEvidencePrompt} from '../bot/deepseek-rules.mjs'
const c=await loadProductionRulesCorpus()
for(const term of ['Alert','Stealth','Mimetism','Courage','Sixth Sense']){
  const question='Can I declare '+term+' while Engaged?'
  const corpus=withAutomaticRules(c,question)
  assert.match(clarifyAutomatic(corpus.automaticContext,question,question),/otherwise eligible/)
  assert.ok(corpus.automaticContext?.names.includes(term.toLowerCase()),term)
  assert.ok(missesAutomaticEffect(corpus.automaticContext,question,{answer:'No. The state limits declarations to the listed skills.'}))
  assert.ok(!missesAutomaticEffect(corpus.automaticContext,question,{answer:'No ARO is declared. The trooper may still use the effect if eligible.'}))
  const prompt=buildRulesEvidencePrompt(c,question,{limit:6,maxEvidenceCharacters:12000})
  assert.match(prompt.text,/Automatic Skills require neither/)
}
assert.equal(withAutomaticRules(c,'Can I declare Dodge?'),c)
const access=buildRulesEvidencePrompt(c,'Can I dodge through a doorway?',{limit:6,maxEvidenceCharacters:12000})
assert.match(access.text,/Narrow Gate/i)
let called=0,flags,reply
const handler=rulesDesk(async()=>{throw Error('ordinary route entered')},null,console,100,async({question})=>{
  called++
  return {question,answerSource:'PENDING_OPENAI',deepSeek:{answer:'Yes. Test response.',sources:[]}}
})
for(const user of ['player','owner']){
  await handler({user:{id:user},guildId:'sample',client:{application:{owner:{id:'owner'}}},commandName:'rules',
    isChatInputCommand:()=>true,options:{get:k=>k==='test'?{value:true}:null,getString:k=>k==='question'?'Test?':'en',getBoolean:()=>false},
    reply:async p=>{reply=p},deferReply:async p=>{flags=p.flags},editReply:async p=>{reply=p}})
  if(user==='player'){assert.equal(called,0);assert.equal(reply.flags,64)}
}
assert.equal(called,1)
assert.equal(flags,64)
assert.deepEqual(reply.components,[])
assert.match(reply.embeds[0].description,/Yes. Test response/)
console.log('LLH blind test passed: owner isolation, private response, automatic effect retrieval and declaration checks')
