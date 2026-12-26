import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { retrieveRulesReference, verifiedRulesInteraction, createRulesInteractionHandler, formatRulesDiscordResponse } from '../bot/rules-command.mjs'
import { loadProductionRulesCorpus, buildRulesReference } from '../bot/infinity-rules-service.mjs'
import { buildRulesEvidencePrompt, validateDirectAnswer } from '../bot/deepseek-rules.mjs'
import { webRuling } from '../bot/rules-desk.mjs'

const questions = [
  'can a hidden deployment reveal to cancel a cautious move',
  'can a hidden deployment model reveal to cancel another models cautious move?',
  'Can a hidden deployment trooper reveal to cancel another model’s Cautious Movement?',
  'Can a model in Hidden Deployment reveal to stop an enemy cautious movement?',
  'Can a trooper in Hidden Deployment declare an ARO against Cautious Movement?',
  'Can a Hidden Deployment trooper react to a Cautious Move within its Zone of Control?',
  'Can a Hidden Deployment unit cancel my Cautious Movement by revealing?',
  'Could an enemy Hidden Deployment model reveal itself to interrupt a Cautious Move?',
  'Can a trooper in Hidden Deployment State react during a Cautious Movement?',
  'May a reactive Hidden Deployment trooper declare an ARO to a Cautious Move?',
  'Can the model in Hidden Deployment reveal in response to my Cautious Movement?',
  'Can a Hidden Deployment model break an enemy Cautious Movement?',
]
const corpus=await loadProductionRulesCorpus()
const forbiddenProvider=async()=>{throw Error('Explicit Cautious Movement REMEMBER must not call AI')}
const urls=['https://infinitythewiki.com/Cautious_Movement','https://infinitythewiki.com/Hidden_Deployment_State']
for(const question of questions)for(const its of [true,false]){
  const r=await retrieveRulesReference({question,its,deepSeek:forbiddenProvider})
  assert.equal(r.answerSource,'VERIFIED_RULES',question)
  assert.equal(r.deepSeek.conclusion,'NO',question)
  assert.equal(r.deepSeek.certainty,'EXPLICIT RULES ANSWER')
  assert.equal(r.deepSeek.interpretationRequired,false)
  assert.match(r.deepSeek.answer,/otherwise generates no AROs/)
  assert.match(r.deepSeek.answer,/Model\/Marker check/)
  assert.match(r.deepSeek.answer,/not permission to create an ARO/)
  assert.match(r.deepSeek.answer,/separate Hacking Area restriction for Hackable Models where applicable/)
  assert.match(r.deepSeek.answer,/returning to a Marker State in LoF is a different interaction/)
  assert.deepEqual(r.deepSeek.sources.map(s=>s.url),urls)
  const rendered=formatRulesDiscordResponse(r)
  const text=rendered.embeds[0].fields.find(f=>f.name==='ANSWER').value
  assert.match(text,/\*\*NO\*\*/)
  assert.doesNotMatch(text,/…/)
  assert.match(rendered.embeds[0].footer.text,/no provider call/)
  for(const u of urls)assert.ok(rendered.embeds[0].fields.find(f=>f.name==='OFFICIAL SOURCES').value.includes(u))
}

function evidence(question,options){
  const e=buildRulesEvidencePrompt(corpus,question,options)
  const entries=JSON.parse(e.text.split('\n').at(-1)).entries
  const decisive=entries.find(c=>c.page==='32'&&c.section==='CAUTIOUS MOVEMENT')
  assert.ok(decisive,question)
  assert.match(decisive.text,/REMEMBER/)
  assert.match(decisive.text,/not a Model or Marker/)
  assert.match(decisive.text,/cannot generate a reaction to Cautious Movement through LoF or ZoC/)
  assert.match(decisive.text,/Hackable Trooper in Model form/)
  const hd=entries.find(c=>c.page==='161'&&c.section==='HIDDEN DEPLOYMENT STATE — EFFECTS')
  const cancel=entries.find(c=>c.page==='162'&&c.section==='HIDDEN DEPLOYMENT STATE — CANCELLATION')
  assert.ok(hd&&cancel,question)
  assert.match(hd.text,/recorded position is checked/)
  assert.match(cancel.text,/returning to Camouflaged or Impersonation State/)
  assert.match(cancel.text,/not its Cautious Movement/)
  assert.ok(entries.indexOf(decisive)<7&&entries.indexOf(hd)<7&&entries.indexOf(cancel)<7,question)
  assert.match(e.text,/revealing on a legal ARO does not create one retroactively/)
  return e
}
for(const question of questions.slice(0,2)){
  for(const options of [{},{limit:6,maxEvidenceCharacters:12000}]){
    const e=evidence(question,options)
    assert.ok(e.terminology.entities.some(x=>x.normalizedName==='cautious movement'))
    assert.ok(!e.terminology.entities.some(x=>x.normalizedName==='move'))
  }
}
assert.equal(corpus.chunks.some(c=>c.section==='CAUTIOUS MOVEMENT'&&c.pdfPage===77),false)
assert.equal(buildRulesReference(corpus,'What is Cautious Movement?').rules[0].pdfPage,32)

const mixed=[
  'Can a trooper in Hidden Deployment use Cautious Movement?',
  'Can a Hidden Deployment trooper declare Cautious Movement and keep its Camouflage marker?',
  'Can a Hidden Deployment hacker declare an ARO against a Hackable trooper using Cautious Movement in its Hacking Area?',
  'If an enemy starts in the LoF of another Model, can a Hidden Deployment trooper reveal during Cautious Movement?',
  'Can a TAG declare Cautious Movement near Hidden Deployment?',
  'Can a Hidden Deployment trooper reveal to cancel Cautious Movement if the mover is Targeted?',
  'Can a Hidden Deployment trooper reveal to cancel Cautious Movement if the mover has Stealth?',
  'Can a Hidden Deployment trooper reveal to cancel Cautious Movement and prevent re-entering Impersonation?',
  'Can a Hidden Deployment Swiss Guard reveal to cancel a Cautious Move?',
  'Can a Hidden Deployment trooper reveal to cancel a Cautious Move and Berserk with Super-Jump?',
  'Can a Hidden Deployment trooper reveal to cancel a Cautious Move during a scenario exception?',
  'Can a Hidden Deployment trooper react if it was already revealed when Cautious Movement began?',
  'Can a Hidden Deployment trooper prevent an opponent returning to its Marker State after Cautious Movement?',
]
let hits=0
for(const question of mixed){
  assert.equal(verifiedRulesInteraction(question,corpus),null,question)
  let r=await retrieveRulesReference({question,deepSeek:async()=>{hits++;return{status:'TEST_PROVIDER'}}})
  assert.equal(r.status,'TEST_PROVIDER',question)
  for(const options of [{},{limit:6,maxEvidenceCharacters:12000}])evidence(question,options)
}
assert.equal(hits,mixed.length)
const normal=await retrieveRulesReference({question:'Can cautious move in zoc without stealth?',deepSeek:forbiddenProvider})
assert.equal(normal.benchmark.id,'new-topic-2-502')
const delay=await retrieveRulesReference({question:'If my hidden deployment trooper delays, does it reveal?',deepSeek:forbiddenProvider})
assert.equal(delay.benchmark.id,'new-topic-2-501')
const impersonation=await retrieveRulesReference({question:'Can I use Cautious Movement within the ZoC of an enemy Impersonation marker?',deepSeek:forbiddenProvider})
assert.equal(impersonation.deepSeek.interpretationRequired,true)
const reentry='Can a trooper in Hidden Deployment reveal to prevent an enemy from re-entering Impersonation State?'
assert.equal(verifiedRulesInteraction(reentry,corpus),null)
for(const options of [{},{limit:6,maxEvidenceCharacters:12000}]){
  const e=buildRulesEvidencePrompt(corpus,reentry,options)
  const entries=JSON.parse(e.text.split('\n').at(-1)).entries
  assert.ok(entries.some(c=>c.page==='162'&&c.section==='HIDDEN DEPLOYMENT STATE — CANCELLATION'&&/announces their intention/.test(c.text)))
}
// The original safety check remains strict; the direct official ruling avoids
// the rejected provider route rather than permitting contradictory output.
const e=evidence(questions[0],{})
const id=JSON.parse(e.text.split('\n').at(-1)).entries[0].id
const grounded={questionMeaning:questions[0],questionType:'BINARY',materialAmbiguities:[],assumptions:[],requirementChecks:[{requirement:'ARO eligibility',satisfied:false,explanation:'Only the hidden trooper’s LoF/ZoC is asserted',citationIds:[id]}],practicalResult:'No valid reaction solely through LoF/ZoC',requestedOutcomeApplies:false,answer:'No. This move gives no ARO on these facts.',conclusion:'NO',certainty:'EXPLICIT RULES ANSWER',citationIds:[id]}
assert.ok(validateDirectAnswer(grounded,corpus,e.evidenceIds).ok)
assert.match(validateDirectAnswer({...grounded,conclusion:'YES'},corpus,e.evidenceIds).reason,/contradicts/)
assert.match(validateDirectAnswer({...grounded,assumptions:['The target is Hackable']},corpus,e.evidenceIds).reason,/unsupported assumption/)

// Exercise both user entry points without any actual Discord send or AI call.
const tmp=await mkdtemp(join(tmpdir(),'rules-cautious-hidden-'))
const before=process.env.BOT_FEEDBACK_PATH
process.env.BOT_FEEDBACK_PATH=tmp
try{
  for(const question of questions.slice(0,2))for(const its of [true,false]){
    const portal=await webRuling(retrieveRulesReference,{question,its,guild:'isolated-test-guild',ai:false,notify(){throw Error('No AI notification expected')}})
    assert.match(portal.answer,/^No\./)
    assert.match(portal.title,/Explicit rule/)
    assert.equal(portal.sources.length,2)
    for(const u of urls)assert.ok(portal.sources.some(s=>s.includes(u)))
    let response
    await createRulesInteractionHandler()({user:{id:'test-player'},guildId:'isolated-test-guild',commandName:'rules',isChatInputCommand:()=>true,options:{getString:key=>key==='question'?question:'en',getBoolean:key=>key==='its'&&its},reply:async p=>{response=p},deferReply:async()=>{},editReply:async p=>{response=p}})
    assert.match(response.embeds[0].title,/Explicit rule/)
    assert.match(response.embeds[0].description,/No\. If the Cautious Movement/)
    assert.equal(response.allowedMentions.parse.length,0)
  }
}finally{
  if(before===undefined)delete process.env.BOT_FEEDBACK_PATH
  else process.env.BOT_FEEDBACK_PATH=before
  await rm(tmp,{recursive:true,force:true})
}
console.log('Cautious Movement / Hidden Deployment regression passed: '+questions.length+' questions x core/ITS, '+mixed.length+' full evidence controls, previous benchmark and Impersonation, strict validator, Portal/Discord mock.')
