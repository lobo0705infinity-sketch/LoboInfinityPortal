import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { retrieveRulesReference, verifiedRulesInteraction, formatRulesDiscordResponse, createRulesInteractionHandler } from '../bot/rules-command.mjs'
import { buildRulesEvidencePrompt } from '../bot/deepseek-rules.mjs'
import { loadProductionRulesCorpus, buildRulesReference } from '../bot/infinity-rules-service.mjs'
import { webRuling } from '../bot/rules-desk.mjs'

const original = 'can you berserk using super jump to gain 2 additional inches?'
const corpus = await loadProductionRulesCorpus()
const forbiddenProvider = async () => { throw Error('The verified Berserk/Super-Jump answer must not call a provider') }
const questions = [
  original,
  'Can a trooper declare Berserk with Super-Jump?',
  'Could I use Berserk by using Super Jump to gain two extra inches?',
  'Does Super-Jump add two extra inches to Berserk?',
  'Does Super-Jump increase Berserk movement by 2 inches?',
  'Can I replace Move in Berserk with Super-Jump?',
  'Can I use Super-Jump instead of Move in Berserk?',
  'Can I declare Super-Jump as part of a Berserk charge?',
  'Can you use Berserk and Super-Jump in the same Order?',
  'Can you Super-Jump during Berserk?',
  'Can Berserk be combined with Super-Jump?',
  'Does Super-Jump increase the range of Berserk?',
  'May a model perform Berserk using superjump?',
]
const urls = [
  'https://infinitythewiki.com/Berserk', 'https://infinitythewiki.com/Super-Jump',
  'https://infinitythewiki.com/Jump', 'https://infinitythewiki.com/CC_Attack',
]
for (const question of questions) for (const its of [true,false]) {
  const result = await retrieveRulesReference({question,its,deepSeek:forbiddenProvider})
  assert.equal(result.answerSource,'VERIFIED_RULES',question)
  assert.equal(result.deepSeek.conclusion,'NO',question)
  assert.equal(result.deepSeek.certainty,'EXPLICIT RULES ANSWER')
  assert.equal(result.deepSeek.interpretationRequired,false)
  assert.match(result.deepSeek.answer,/one Long Skill consisting specifically of Move \+ CC Attack/)
  assert.match(result.deepSeek.answer,/sum of both MOV values, not that sum plus 2 inches/)
  assert.match(result.deepSeek.answer,/in LoF at declaration/)
  assert.match(result.deepSeek.answer,/Idles without moving or attacking/)
  assert.match(result.deepSeek.answer,/Short Skill uses first MOV \+ 2 inches \(or the bracketed profile distance instead\)/)
  assert.match(result.deepSeek.answer,/Long Skill uses first MOV \+ 4 inches/)
  assert.match(result.deepSeek.answer,/first Basic Short Skill \+ CC Attack can be legal/)
  assert.match(result.deepSeek.answer,/not Berserk and receives no Berserk bonuses/)
  assert.deepEqual(result.deepSeek.sources.map(s=>s.url),urls)
  const rendered = formatRulesDiscordResponse(result)
  const answer = rendered.embeds[0].fields.find(f=>f.name==='ANSWER').value
  assert.match(answer,/\*\*NO\*\*/)
  assert.doesNotMatch(answer,/…/)
  assert.match(rendered.embeds[0].footer.text,/no provider call/)
  for(const url of urls) assert.ok(rendered.embeds[0].fields.find(f=>f.name==='OFFICIAL SOURCES').value.includes(url))
}

// Test the corrected corpus independently from the no-provider rule. The
// defining source for Super-Jump must not be the Aerial sidebar masquerading
// as Super-Jump, and compact retry evidence must preserve all controlling skills.
assert.equal(corpus.chunks.some(c=>c.pdfPage===86&&c.canonicalTerm==='super-jump'),false)
const reference = buildRulesReference(corpus,'What is Super Jump?')
assert.equal(reference.rules[0].ruleName,'SUPER-JUMP')
assert.equal(reference.rules[0].pdfPage,113)
function assertEvidence(question,options,requireBerserk=false,requireCC=false) {
  const evidence = buildRulesEvidencePrompt(corpus,question,options)
  const entries = JSON.parse(evidence.text.split('\n').at(-1)).entries
  assert.ok(evidence.terminology.entities.some(e=>e.normalizedName==='super-jump'),question)
  const sj = entries.find(e=>e.page==='113'&&e.section==='SUPER-JUMP')
  assert.ok(sj,question)
  assert.match(sj.text,/first Basic Short Skill/)
  assert.match(sj.text,/bracketed distance replaces the 2 inches for Short Jump only/)
  assert.match(sj.text,/first MOV plus 4 inches/)
  assert.ok(entries.some(e=>e.page==='34'&&/^JUMP\b/.test(e.text)),question)
  if(requireBerserk) assert.ok(entries.some(e=>e.page==='86'&&/declare Move \+ CC Attack/.test(e.text)),question)
  if(requireCC) assert.ok(entries.some(e=>e.page==='51'&&/Silhouette contact with an enemy Model or Target/.test(e.text)),question)
  return evidence
}
for(const opt of [{},{limit:6,maxEvidenceCharacters:12000}]) {
  const e=assertEvidence(original,opt,true,true)
  assert.match(e.text,/Super-Jump changes Jump, not Move or the Berserk distance/)
  assert.doesNotMatch(e.text,/For Berserk in a Fireteam, read/)
  assertEvidence('Can I Super-Jump + CC Attack?',opt,false,true)
  assertEvidence('What is the Short Jump range of Super-Jump (6 inches)?',opt)
  assertEvidence('Can Fireteam members Berserk using Super-Jump?',opt,true,true)
}
const mixedQuestions = [
  'Can a Fireteam Berserk using Super-Jump?',
  'Can Fireteam members Berserk using Super-Jump and attack different targets?',
  'Can my Fireteam Berserk using Super-Jump, and must I tell my opponent its name?',
  'Can we Berserk using Super-Jump, and can E/M destroy a repeater?',
  'Can a Morlock Berserk using Super-Jump?',
  'Can a trooper in Engaged State Berserk using Super-Jump?',
  'Can I use Berserk with Super-Jump while Impetuous?',
  'Can I use Berserk and Super-Jump with a scenario exception?',
  'Can I Berserk using Super-Jump, then use Dodge?',
  'Can I use Berserk with Super-Jump near a template blast in mid-air?',
  'Can I Super-Jump + CC Attack?',
  'What is the Short Jump range of Super-Jump (6 inches)?',
  'Can Super-Jump be used as a Long Skill or with Jet Propulsion?',
  'Can coordinated troopers Berserk with Super-Jump?',
]
let fallbackCalls=0
const mockProvider = async ({question,corpus:providedCorpus}) => {
  fallbackCalls++
  assert.ok(providedCorpus.chunks.some(c=>c.pdfPage===113&&c.canonicalTerm==='super-jump'))
  return {question,status:'TEST_FALLBACK'}
}
for (const question of mixedQuestions) {
  assert.equal(verifiedRulesInteraction(question,corpus),null,question)
  const result=await retrieveRulesReference({question,deepSeek:mockProvider})
  assert.equal(result.status,'TEST_FALLBACK',question)
  assert.equal(result.question,question)
}
assert.equal(fallbackCalls,mixedQuestions.length)
const ordinary=await retrieveRulesReference({question:'Can I Berserk while engaged?',deepSeek:forbiddenProvider})
assert.equal(ordinary.benchmark.id,'new-topic-2-520')
assert.equal(ordinary.deepSeek.conclusion,'YES')
const fireteam=await retrieveRulesReference({question:'Can Fireteam members Berserk different targets?',deepSeek:forbiddenProvider})
assert.equal(fireteam.answerSource,'LOBO_TO_RULING')
assert.equal(fireteam.deepSeek.interpretationRequired,true)

// Exercise both user entry paths without external requests/Discord messages.
// The Rules Desk stores the Discord response only in a temporary local folder.
const temp=await mkdtemp(join(tmpdir(),'rules-berserk-jump-check-'))
const previousRoot=process.env.BOT_FEEDBACK_PATH
process.env.BOT_FEEDBACK_PATH=temp
try {
  let notifyCalls=0
  for(const its of [true,false]) {
    const portal=await webRuling(retrieveRulesReference,{question:original,its,guild:'isolated-test-guild',ai:false,notify(){notifyCalls++;throw Error('No AI-fallback notification permitted')}})
    assert.match(portal.answer,/^No\./)
    assert.match(portal.title,/Explicit rule/)
    assert.equal(portal.sources.length,4)
    for(const url of urls) assert.ok(portal.sources.some(s=>s.includes(url)))
  }
  assert.equal(notifyCalls,0)
  let response
  const handler=createRulesInteractionHandler()
  await handler({user:{id:'test-player'},guildId:'isolated-test-guild',
    commandName:'rules',isChatInputCommand:()=>true,options:{getString:key=>key==='question'?original:'en',getBoolean:key=>key==='its'},
    reply:async p=>{response=p},deferReply:async()=>{},editReply:async p=>{response=p}})
  assert.match(response.embeds[0].title,/Explicit rule/)
  assert.match(response.embeds[0].description,/No\. Berserk/)
  assert.equal(response.allowedMentions.parse.length,0)
} finally {
  if(previousRoot===undefined)delete process.env.BOT_FEEDBACK_PATH
  else process.env.BOT_FEEDBACK_PATH=previousRoot
  await rm(temp,{recursive:true,force:true})
}
console.log('Berserk/Super-Jump regression passed: '+questions.length+' direct variants x core/ITS, '+mixedQuestions.length+' compound/profile fallbacks, corrected full/compact evidence, ordinary Berserk, existing TO ruling, Portal and Discord delivery.')
