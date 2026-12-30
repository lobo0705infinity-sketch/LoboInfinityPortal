import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import {retrieveRulesReference as retrieve,createRulesInteractionHandler} from '../bot/rules-command.mjs'
import {webRuling} from '../bot/rules-desk.mjs'
import {buildRulesEvidencePrompt} from '../bot/deepseek-rules.mjs'
import {loadProductionRulesCorpus} from '../bot/infinity-rules-service.mjs'
const corpus=await loadProductionRulesCorpus()
for(const [question,expected] of [
 ['Can you still dodge as a ARO during a speculative attack even if their attack fails?','Yes.'],
 ['If a combat jump troop with explosion fails its PH roll to land the combat jump, does the ARO troop get to dodge if the template was going to hit them?','No.']
]){
 for(const its of [true,false]){
  const r=await webRuling(retrieve,{question,its,guild:'timing-regression',ai:false,notify(){}})
  assert.match(r.title,/Verified ruling/)
  console.log(r.title,r.answer)
  assert.ok(r.answer?.startsWith(expected))
 }
const temp=await mkdtemp(join(tmpdir(),'rules-timing-check-'))
const previousRoot=process.env.BOT_FEEDBACK_PATH
process.env.BOT_FEEDBACK_PATH=temp
try {
  let response
  const handler=createRulesInteractionHandler()
  await handler({user:{id:'test-player'},guildId:'isolated-test-guild',
    commandName:'rules',isChatInputCommand:()=>true,options:{getString:key=>key==='question'?question:'en',getBoolean:key=>key==='its'},
    reply:async p=>{response=p},deferReply:async()=>{},editReply:async p=>{response=p}})
  assert.match(response.embeds[0].title,/Verified ruling/)
  console.log(response.embeds[0].description)
  assert.ok(response.embeds[0].description.includes(expected))
  assert.equal(response.allowedMentions.parse.length,0)
} finally {
  if(previousRoot===undefined)delete process.env.BOT_FEEDBACK_PATH
  else process.env.BOT_FEEDBACK_PATH=previousRoot
  await rm(temp,{recursive:true,force:true})
}
}
for(const [question,terms] of [
 ['What happens after Combat Jump (Explosion) fails against a Fireteam?',['final base position','Reactive Player declares all their AROs']],
 ['Can Doctor act after a failed Dodge?',['DOCTOR','DODGE']],
 ['Can I use Decoy with Courage?',['DECOY','COURAGE']]
]){
 const {text}=buildRulesEvidencePrompt(corpus,question,{limit:6,maxEvidenceCharacters:8000})
 for(const term of terms)assert.ok(text.includes(term),term)
}
