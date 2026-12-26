import './rules-cautious-hidden-check.mjs'
import './rules-berserk-jump-check.mjs'
import { createRulesAnswerCache } from '../bot/rules-answer-cache.mjs'
import { OPENAI_RULES_MODEL, RULES_AI_POLICY_VERSION } from '../bot/deepseek-rules.mjs'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import './rules-berserk-fireteam-check.mjs'
import { readFile } from 'node:fs/promises'
import vm from 'node:vm'
const root = new URL('../', import.meta.url)
const corpus = { manifest: { sources: [{ id: 'infinity-rules-n5.3', title: 'Infinity Rules', version: '5.3' }] } }
const source = await readFile(new URL('bot/rules-command.mjs', root), 'utf8')
let providerCalls = 0, benchmarkCalls = 0
const context = vm.createContext({
  // Source-evaluation harness mirrors imports without accessing production
  // environment or persistent cache. Keep the test cache entirely in memory.
  join, process: { env: {} }, OPENAI_RULES_MODEL, RULES_AI_POLICY_VERSION,
  createRulesAnswerCache: () => createRulesAnswerCache(), engagedAlertBenchmark: () => null, loadRulesBenchmark: async () => ({}),
  ApplicationCommandOptionType: { String: 3 },
  normalizeRuleText: (value) => String(value ?? '').normalize('NFKD').replace(/[^a-zA-Z0-9+.-]+/g, ' ').trim().toLowerCase(),
  loadProductionRulesCorpus: async () => corpus,
  resolveRulesModelMentions: async () => ({ models: [] }),
  openAIRules: async () => { providerCalls++; return { fallback: true } },
  findApprovedRulesAnswer: async () => { benchmarkCalls++; return null },
})
vm.runInContext(source.replace(/^import .*$/gm, '').replace(/\bexport /g, ''), context)
const cases = [
  ['Can unit cautious move inside enemy zoc, but the enemy is in impersonation?', 'NO', /No without Stealth/],
  ['Can unit cautious move inside enemy zoc, but that enemy is in impersonation?', 'NO', /No without Stealth/],
  ['Can I use Cautious Movement within the ZoC of an enemy Impersonation marker?', 'NO', /enemy Marker for this check/],
  ['May a trooper declare Cautious Movement inside the Zone of Control of an IMPersonation-2 marker?', 'NO', /declining to react changes nothing/],
  ['Can a trooper without Stealth use Cautious Movement within the ZoC of an enemy Impersonation marker?', 'NO', /other enemies with an ARO opportunity/],
  ['Can a trooper with Stealth use Cautious Movement within the ZoC of an enemy Impersonation marker?', 'YES', /remaining outside the marker’s LoF/],
  ['Can I use Cautious Movement within the ZoC of an enemy Impersonation marker with Stealth?', 'YES', /Sixth Sense or Combat Instinct/],
  ['Can I use Cautious Movement within the ZoC of an enemy Impersonation marker without Stealth?', 'NO', /starting or ending/],
  ['Can unit cautious move inside enemy zoc, but that enemy is in impersonation if it has stealth and stays outside its LoF?', 'YES', /other Cautious Movement conditions/],
  ['when does nfb stop applying?', 'DEPENDS', /until the new effect is canceled or voluntarily deactivated/],
  ['When does Negative Feedback end?', 'DEPENDS', /revealing the hacker ends Cybermask/],
  ['a trooper with mimetism is in cybermask. An active enemy trooper declares discover shoot against them. Does Mim reactivate after the successful discover roll or only after the order resolution?', 'YES', /same Order/],
  ['Does Mimetism return for the shot after successful Discover + BS Attack against Cybermask?', 'YES', /suppresses Mimetism for the Discover Roll/],
  ['does a nanoscreen model gain the +6 to save from vitroferro deployable cover', 'NO', /No Cover prohibits Partial Cover MODs/],
  ['Can a trooper with Nanoscreen gain +6 to saving rolls from Vitroferro cover?', 'NO', /does not produce \+9/],
  ['Does Nanoscreen stack with Vitroferro cover?', 'NO', /Nanoscreen still imposes -3 BS/],
  ['Can a model with No Cover claim the cover bonus from Vitroferro deployable cover?', 'NO', /cannot gain its \+6/],
  ['can an engineer clear the state of total control (possessed state) from a tag', 'NO', /cannot cancel Possessed State/],
  ['Can an Engineer cancel Possessed State?', 'NO', /1 Command Token/],
  ['Can my Engineer remove possession from my TAG?', 'NO', /fail a Saving Roll/],
  ['Does the Engineer skill remove Total Control from a TAG?', 'NO', /Silhouette contact does not remove Possessed/],
  ['when can you voluntarily break a fireteam', 'YES', /before either player spends the next Order/],
  ['Can I voluntarily cancel my Fireteam?', 'YES', /without spending an Order or Command Token/],
  ['May you disband a link team in the reactive turn?', 'YES', /Active or Reactive Turn/],
  ['How do I break a linked team?', 'YES', /entire Fireteam/],
  ['Can I cancel a fireteam for free?', 'YES', /without spending an Order or Command Token/],
  ['Do models in camo state reload during the states phase if a unit with baggage is within zone of control', 'YES', /not a declaration of the Reload/],
  ['Do models in camo state reload during the states phase if a unit with baggage is within zone of control', 'YES', /does not reveal the marker/],
  ['Can a camouflaged trooper reload in the States Phase if an allied unit with Baggage is in ZoC?', 'YES', /Non-Reloadable/],
  ['May a model in Camouflaged State regain Disposable uses during the States Phase when it is in the Zone of Control of an allied Baggage trooper?', 'YES', /automatically cancels Unloaded/],
  ['Can a camouflaged trooper declare Reload during the States Phase?', 'NO', /automatically regain/],
  ['what happens if you transmute but you can’t fit', 'DEPENDS', /Dodge and Engineer cannot cancel it/],
  ["what happens if you transmute but you can't fit", 'DEPENDS', /centre-aligned or edge-aligned/],
  ['can you guts prone if you are immobilized', 'NO', /cannot voluntarily fail/],
  ['Can you go prone through a Guts Roll while in immobilised-B state?', 'NO', /merely declaring Dodge/],
  ['can you target a model witha template weapon if it would hit your own hvt', 'DEPENDS', /no PS value that inflicts no States/],
  ['Can you target a model with a template weapon if it would affect your HVT?', 'DEPENDS', /Other shots in the same Burst/],
  ['what happens if you do a transmutation but cant fit', 'DEPENDS', /Dodge and Engineer cannot cancel it/],
  ['what happens if you do a transmutation but cannot fit?', 'DEPENDS', /mandatory and inevitable/],
  ['What happens when transmutation happens and the new silhouette cannot fit in the available space?', 'DEPENDS', /optional profile changes/],
  ['does speculative attack ignore dodge-3?', 'YES', /defender.*-3 PH/],
  ['Does Speculative Attack ignore Dodge (-3)?', 'YES', /ignored/],
  ['can you reset if you are immobilised a and immobilised b?', 'NO', /simultaneously/],
  ['can you reset if you are immobilized-A and immobilized-B?', 'NO', /prohibits Dodge/],
  ['can you reset against hacking in immobilised-A state?', 'NO', /both the Active and Reactive/],
  ['can you reset in immobilized-a state in the active turn?', 'NO', /PH -6/],
  ['can you reset in immobilized-a state in the reactive turn?', 'NO', /cannot be declared/],
  ['does discover through white noise triggers bs attack aro from msv 1 model', 'NO', /Discover is not a BS Attack/],
  ['Does Discover through White Noise allow a BS Attack ARO from an MSV1 trooper?', 'NO', /cannot draw LoF/],
  ['when do you get cover from height?', 'DEPENDS', /roof or platform you stand on/],
  ['When do I gain Partial Cover from elevation?', 'DEPENDS', /do not need a parapet or to be Prone/],
  ['Does height grant cover?', 'DEPENDS', /Merely being higher is not automatic cover/],
  ['Can elevation provide Partial Cover?', 'DEPENDS', /whole Silhouette/],
  ['Do you get cover on a roof?', 'DEPENDS', /blocks all LoF/],
  ['Can a trooper gain cover from an elevated position?', 'DEPENDS', /cover-denying rules still apply/],
  ['Can you shoot a mine with mine dispenser underneath an enemy camo marker?', 'DEPENDS', /No if.*only enemy/],
  ['Can I fire a mine using a Mine Dispenser next to an enemy Camouflage Marker?', 'DEPENDS', /valid, non-camouflaged enemy/],
  ['May you use a Mine Dispenser near a camouflaged marker?', 'DEPENDS', /does not waive this restriction/],
  ['When a template weapon like hrl hits a target mid air does the template only expand upward ? Or does it go downward too?', 'INTERPRETATION', /hemisphere \(a dome\)/],
  ['when a template weapon hits a model in mid air how does the template form or what shape does it make?', 'INTERPRETATION', /direction is an interpretation/],
]
for (const [question, conclusion, detail] of cases) {
  const result = await context.retrieveRulesReference({ question })
  assert.ok(result.deepSeek, question)
  assert.equal(result.deepSeek.conclusion, conclusion, question)
  assert.match(result.deepSeek.answer, detail, question)
  assert.ok(result.deepSeek.sources.every((item) => ['infinitythewiki.com', 'assets.corvusbelli.net'].includes(new URL(item.url).hostname)))
  const payload = context.formatRulesDiscordResponse(result)
  assert.ok(payload.embeds[0].fields.find((field) => field.name === 'ANSWER').value.length <= 1024)
}
assert.equal(providerCalls, 0)
assert.equal(benchmarkCalls, cases.length, 'check approved corrections before verified answers')
const cautious = await context.retrieveRulesReference({ question: cases[0][0] })
assert.equal(cautious.deepSeek.certainty, 'EVIDENCE-BOUNDED INTERPRETATION')
assert.equal(cautious.deepSeek.interpretationRequired, true)
assert.deepEqual(Array.from(cautious.deepSeek.sources, item => item.section), ['Cautious Movement', 'Impersonation State', 'Stealth', 'Alignment'])
const cautiousPayload = context.formatRulesDiscordResponse(cautious)
const cautiousText = cautiousPayload.embeds[0].fields.find(field => field.name === 'ANSWER').value
assert.match(cautiousText, /Hackable model/)
assert.match(cautiousText, /Recommended table ruling, not an explicit official clarification/)
assert.match(cautiousText, /declining to react changes nothing/)
assert.doesNotMatch(cautiousText, /provided the impersonator remains unrevealed/)
assert.match(cautiousText, /eligibility restrictions/)
for (const question of [
  'Can I use Cautious Movement within the ZoC of an enemy Impersonation marker if it reveals?',
  'Can a TAG use Cautious Movement within the ZoC of an enemy Impersonation marker?',
  'Can I use Cautious Movement inside an enemy camouflage marker ZoC?',
  'Can my impersonating trooper use Cautious Movement within an enemy ZoC?',
]) assert.equal((await context.retrieveRulesReference({ question })).fallback, true, question)
for (const question of [
  'Does Mimetism return for the shot after successful Discover + BS Attack against Cybermask under a scenario exception?',
  'Does Mimetism return for the shot after successful Discover + BS Attack against Cybermask with White Noise?',
  'Can an Engineer cancel Possessed State under a special scenario exception?',
  'Can an Engineer cancel Isolated State?',
  'Can an Engineer repair a wound on a Possessed TAG?',
  'Can a camouflaged trooper reload in the States Phase if an allied unit with Baggage is in ZoC but unconscious?',
  'Can a camouflaged trooper reload in the States Phase if an allied unit with Baggage is in ZoC and the weapon is Non-Reloadable?',
  'Can a camouflaged trooper declare Reload in the Active Turn?',
  'Does speculative attack ignore the no LoF dodge penalty?',
  'Can you reset in immobilized-b state?',
  'Does a BS Attack through white noise trigger an MSV1 ARO?',
  'Can an MSV1 model see through smoke?',
  'Can you reset in immobilized-a state with a special scenario exception?',
  'Can a single member voluntarily leave a Fireteam?',
  'Can I cancel a Fireteam after the enemy spends an Order?',
  'Can I break a Fireteam and form another one for free?',
]) {
  const result = await context.retrieveRulesReference({ question })
  assert.equal(result.fallback, true, question)
}
for (const question of [
  'Does an Impetuous trooper get cover from height?',
  'Do I get cover on a roof while using Climb?',
  'Can I gain cover from height against a template weapon?',
  'Does height grant cover under a special scenario exception?',
]) assert.equal((await context.retrieveRulesReference({ question })).fallback, true, question)
assert.equal(providerCalls, 24)
const prompt = await readFile(new URL('bot/deepseek-rules.mjs', root), 'utf8')
assert.match(prompt, /intersect the allowed declarations/)
assert.match(prompt, /Without Stealth, starting or ending inside its ZoC prevents ARO suppression/)
assert.match(prompt, /With applicable Stealth and outside the marker’s LoF/)
assert.match(prompt, /not an explicit official clarification/)
assert.doesNotMatch(prompt, /derive the ZoC interaction from that status/)
assert.match(prompt, /Discover is not a BS Attack/)
assert.match(prompt, /defender’s Dodge/)
assert.match(prompt, /automatic Baggage replenishment during the States Phase/)
assert.match(prompt, /Declaring Reload is a separate Attack declaration/)
assert.match(prompt, /must announce it before either player spends the Order/)
console.log('Rules interaction regressions passed: ' + cases.length + ' corrections, 24 unrelated/exception fallbacks, Discord payloads, and AI guidance.')

const { loadProductionRulesCorpus } = await import('../bot/infinity-rules-service.mjs')
const { buildRulesEvidencePrompt } = await import('../bot/deepseek-rules.mjs')
const productionCorpus = await loadProductionRulesCorpus({ force: true })

const mineEvidence = buildRulesEvidencePrompt(productionCorpus, 'Can a named trooper fire a Mine Dispenser near a camo marker with another enemy nearby?')
assert.match(mineEvidence.text, /cannot be placed with an enemy Camouflage Marker.*unless a valid, non-camouflaged enemy/)
assert.match(mineEvidence.text, /Do not transfer the Intuitive Attack option/)
assert.equal(context.verifiedRulesInteraction('Can I fire a mine with a Mine Dispenser near an enemy camo marker if another enemy is nearby?', corpus), null)
assert.equal(context.verifiedRulesInteraction('Can a TAG fire a mine with a Mine Dispenser near an enemy camo marker?', corpus), null)
const mineResult = await context.retrieveRulesReference({ question: cases[cases.length - 3][0] })
assert.equal(mineResult.answerSource, 'VERIFIED_RULES')
assert.equal(mineResult.deepSeek.certainty, 'EXPLICIT RULES ANSWER')
assert.deepEqual(Array.from(mineResult.deepSeek.sources, source => source.section), ['Mine Dispenser', 'Drop Bears', 'Mines'])
const mineDisplay = context.formatRulesDiscordResponse(mineResult).embeds[0].fields.find(field => field.name === 'ANSWER').value
assert.match(mineDisplay, /Total Cover/)
assert.match(mineDisplay, /cannot detonate/)
for (const [question, expected] of [
  ['Can unit cautious move inside enemy zoc, but the enemy is in impersonation?', ['cautious movement', 'impersonation state', 'stealth']],
  ['Can I use Cautious Movement near an IMP-2 marker if it reveals with an ARO?', ['cautious movement', 'impersonation state', 'stealth']],
  ['when does nfb stop applying?', ['negative feedback', 'cybermask']],
  ['Does Mim reactivate after a successful discover shoot against cybermask?', ['negative feedback', 'cybermask', 'impersonation state']],
  ['Does Nanoscreen stack with Vitroferro cover?', ['nanoscreen', 'no cover', 'deployable cover']],
  ['How can my Engineer get a TAG back after Total Control?', ['possessed state', 'engineer', 'total control']],
  ['Can I cancel a Fireteam after the enemy spends an Order?', ['fireteam integrity']],
  ['Do models in camo state reload during the states phase if a unit with baggage is within zone of control', ['baggage', 'reload', 'unloaded state', 'camouflaged state']],
  ['Can an unconscious Baggage trooper replenish a camouflaged trooper?', ['baggage', 'reload', 'unloaded state', 'camouflaged state']],
  ['what happens if you do a transmutation but cant fit', ['replacing game elements', 'transmutation']],
  ['does speculative attack ignore dodge-3?', ['modifiers explained', 'speculative attack']],
  ['can you reset if you are immobilised a and immobilised b?', ['immobilized-a state', 'immobilized-b state', 'replacing game elements']],
  ['does discover through white noise triggers bs attack aro from msv 1 model', ['visibility conditions']],
]) {
  const evidence = buildRulesEvidencePrompt(productionCorpus, question)
  const ids = evidence.evidenceIds
  for (const term of expected) {
    assert.ok(productionCorpus.chunks.some((chunk, index) =>
      chunk.canonicalTerm === term && ids.has('C' + String(index + 1).padStart(4, '0'))), 'missing controlling evidence: ' + term)
  }
}
console.log('Production corpus evidence checks passed.')

for (const question of ['when can you voluntarily break a fireteam', 'How do I disband my link team?']) {
  const evidence = buildRulesEvidencePrompt(productionCorpus, question)
  assert.match(evidence.text, /may voluntarily cancel the Fireteam without spending an Order or Command Token/)
  assert.match(evidence.text, /before either player spends the Order/)
}

const repeatedQuestion = 'Do models in camo state reload during the states phase if a unit with baggage is within zone of control'
const { retrieveRulesReference, createRulesInteractionHandler } = await import('../bot/rules-command.mjs')
for (const question of ['can a stunned model cybermask', 'Can a Hacker in Stunned State declare Cybermask?']) {
  const result = await retrieveRulesReference({ question, deepSeek: async () => { throw new Error('Stunned/Cybermask must bypass AI') } })
  assert.equal(result.benchmark?.id, 'stunned-cybermask', question)
  assert.equal(result.deepSeek.conclusion, 'YES', question)
  assert.match(result.deepSeek.answer, /outside the Line of Fire of all enemy Troopers and Markers/)
  assert.match(result.deepSeek.answer, /-3 roll modifier does not apply/)
  assert.deepEqual(result.deepSeek.sources.map(source => source.url), [
    'https://infinitythewiki.com/Stunned',
    'https://infinitythewiki.com/Cybermask',
  ])
}
const cybermaskInLoF = 'Can a Stunned Hacker use Cybermask while in enemy Line of Fire?'
const cybermaskFallback = await retrieveRulesReference({
  question: cybermaskInLoF,
  deepSeek: async ({ corpus, question }) => buildRulesEvidencePrompt(corpus, question),
})
for (const section of ['STUNNED STATE — EFFECTS', 'CYBERMASK']) {
  assert.ok(productionCorpus.chunks.some((chunk, index) => chunk.section === section
    && cybermaskFallback.evidenceIds.has('C' + String(index + 1).padStart(4, '0'))), 'missing evidence: ' + section)
}

const quickResult = await retrieveRulesReference({ question: cases[0][0], deepSeek: async () => { throw new Error('Fixed answer must not call AI') } })
function fakeInteraction() {
  return { commandName: 'rules', deferred: false, replied: false, calls: [],
    isChatInputCommand: () => true, options: { getString: () => cases[0][0] },
    async reply(payload) { this.replied = true; this.calls.push(['reply', payload]) },
    async deferReply() { this.deferred = true; this.calls.push(['defer']) },
    async editReply(payload) { this.calls.push(['edit', payload]) },
  }
}
const quietLogger = { info() {}, error() {} }
const direct = fakeInteraction()
await createRulesInteractionHandler({ retrieve: async () => quickResult, logger: quietLogger })(direct)
assert.deepEqual(direct.calls.map(call => call[0]), ['reply'])
assert.equal(direct.deferred, false)
for (const [question, conclusion] of cases.slice(0, 9)) {
  const result = await retrieveRulesReference({ question, deepSeek: async () => { throw new Error('Cautious/Stealth ruling must bypass AI') } })
  assert.equal(result.deepSeek.conclusion, conclusion, question)
  const payload = formatRulesDiscordResponseForTest(result)
  assert.match(payload, /eligibility restrictions still apply as modified by Stealth\.$/)
  const interaction = fakeInteraction()
  interaction.options = { getString: () => question }
  await createRulesInteractionHandler({ logger: quietLogger })(interaction)
  assert.deepEqual(interaction.calls.map(call => call[0]), ['reply'], question)
}
function formatRulesDiscordResponseForTest(result) {
  return context.formatRulesDiscordResponse(result).embeds[0].fields.find(field => field.name === 'ANSWER').value
}
console.log('All 9 Cautious Movement/Stealth variants return the corrected ruling directly without AI or truncation.')

let finishAnswer
const slowAnswer = new Promise(resolve => { finishAnswer = resolve })
const slow = fakeInteraction()
slow.deferReply = async function () { this.deferred = true; this.calls.push(['defer']); finishAnswer(quickResult) }
await createRulesInteractionHandler({ retrieve: () => slowAnswer, logger: quietLogger, quickReplyMs: 1 })(slow)
assert.deepEqual(slow.calls.map(call => call[0]), ['defer', 'edit'])
const failed = fakeInteraction()
await createRulesInteractionHandler({ retrieve: async () => { throw new Error('test failure') }, logger: quietLogger })(failed)
assert.deepEqual(failed.calls.map(call => call[0]), ['reply'])
assert.match(failed.calls[0][1].content, /temporarily unavailable/)
console.log('Fast rules answers reply directly; slow answers defer safely; retrieval failures reply without leaving a thinking indicator.')
for (const question of cases.slice(0, 3).map(item => item[0])) {
  const results = await Promise.all(Array.from({ length: 3 }, () => retrieveRulesReference({ question, deepSeek: async () => { throw new Error('Verified Cautious Movement interaction must bypass AI') } })))
  assert.equal(new Set(results.map(result => result.deepSeek.answer)).size, 1)
  assert.ok(results.every(result => result.deepSeek.certainty === 'EVIDENCE-BOUNDED INTERPRETATION'))
  const evidence = buildRulesEvidencePrompt(productionCorpus, question)
  assert.match(evidence.text, /considered an Allied Trooper/)
  assert.match(evidence.text, /both the starting and ending positions/)
  assert.match(evidence.text, /enemy Hackers’ Hacking Areas/)
}
const possessedRepeated = await Promise.all(Array.from({ length: 6 }, () => retrieveRulesReference({ question: 'can an engineer clear the state of total control (possessed state) from a tag', deepSeek: async () => { throw new Error('Verified Possessed ruling must bypass the AI provider') } })))
assert.equal(new Set(possessedRepeated.map(result => result.deepSeek.answer)).size, 1)
assert.ok(possessedRepeated.every(result => result.deepSeek.conclusion === 'NO' && result.deepSeek.certainty === 'EXPLICIT RULES ANSWER'))
const fireteamRepeated = await Promise.all(Array.from({ length: 6 }, () => retrieveRulesReference({ question: 'when can you voluntarily break a fireteam', deepSeek: async () => { throw new Error('Verified Fireteam cancellation must bypass the AI provider') } })))
assert.equal(new Set(fireteamRepeated.map(result => result.deepSeek.answer)).size, 1)
assert.ok(fireteamRepeated.every(result => result.deepSeek.conclusion === 'YES' && result.deepSeek.certainty === 'EXPLICIT RULES ANSWER'))
const repeated = await Promise.all(Array.from({ length: 6 }, () => retrieveRulesReference({ question: repeatedQuestion, deepSeek: async () => { throw new Error('Verified Baggage ruling must bypass the AI provider') } })))
assert.equal(new Set(repeated.map(result => result.deepSeek.answer)).size, 1)
assert.ok(repeated.every(result => result.deepSeek.conclusion === 'YES'))
console.log('Repeated production-corpus Baggage answers remain identical without an AI call.')

for (const question of [
  'does a nanoscreen model gain the +6 to save from vitroferro deployable cover',
  'Can a trooper with Nanoscreen gain +6 to saving rolls from Vitroferro cover?',
]) {
  const result = await retrieveRulesReference({ question, deepSeek: async () => { throw new Error('Verified No Cover ruling must bypass AI') } })
  assert.equal(result.deepSeek.conclusion, 'NO')
  assert.ok(result.deepSeek.sources.some(source => source.url.endsWith('/No_Cover')))
}
for (const question of [
  'Can a Nanoscreen model without No Cover gain the +6 to save from Vitroferro deployable cover?',
  'Can a Nanoscreen model gain the +6 to save from Vitroferro deployable cover under a special scenario exception?',
  'Does Nanoscreen protect against a Comms Attack?',
]) assert.equal(context.verifiedRulesInteraction(question, corpus), null, question)
console.log('Nanoscreen/Vitroferro ruling, controlling evidence, and exception routing passed.')

for (const question of [
  'when does nfb stop applying?',
  'a trooper with mimetism is in cybermask. An active enemy trooper declares discover shoot against them. Does Mim reactivate after the successful discover roll or only after the order resolution?',
]) {
  const results = await Promise.all(Array.from({ length: 3 }, () => retrieveRulesReference({ question, deepSeek: async () => { throw new Error('NFB regression must bypass the AI provider') } })))
  assert.equal(new Set(results.map(result => result.deepSeek.answer)).size, 1)
  assert.ok(results.every(result => result.deepSeek.certainty === 'EXPLICIT RULES ANSWER'))
}
console.log('Both reported NFB questions return consistent production-corpus answers without an AI call.')

const targetedCases = [
  'can a targeted model enter impersonation state?',
  'Can a Targeted trooper re-enter Impersonation?',
  'May my targeted unit return to the Impersonation-1 state?',
  'Can a model in Targeted State enter Impersonation-2?',
  'Could a trooper while in the Targeted state regain Impersonation?',
  'Can a targeted model use Cybermask?',
  'Can my trooper in Targeted State declare Cybermask?',
]
for (const question of targetedCases) {
  const result = await retrieveRulesReference({ question, deepSeek: async () => { throw new Error('Targeted/Impersonation correction must bypass AI') } })
  assert.equal(result.deepSeek.conclusion, 'YES', question)
  assert.equal(result.deepSeek.certainty, 'EXPLICIT RULES ANSWER')
  assert.equal(result.deepSeek.interpretationRequired, false)
  assert.match(result.deepSeek.answer, /being Targeted does not mean.*currently in enemy LoF/)
  assert.match(result.deepSeek.answer, /outside the LoF of enemy Markers or Troopers/)
  assert.match(result.deepSeek.answer, /Targeted remains in effect/)
  assert.match(result.deepSeek.answer, /\+3 Discover MOD/)
  assert.ok(result.deepSeek.sources.some(source => source.url.endsWith('/Targeted_State')))
  const interaction = fakeInteraction()
  interaction.options = { getString: () => question }
  await createRulesInteractionHandler({ logger: quietLogger })(interaction)
  assert.deepEqual(interaction.calls.map(call => call[0]), ['reply'], question)
  const details = fakeInteraction()
  details.isChatInputCommand = () => false
  details.customId = interaction.calls[0][1].components[0].components.find(b=>b.label==='Full Explanation').custom_id
  await createRulesInteractionHandler({ logger: quietLogger })(details)
  assert.equal(details.calls[0][1].flags,64)
  const rendered = details.calls[0][1].content.split('\n\n')[1]
  assert.ok(rendered.length <= 1024)
  assert.match(rendered, /Targeted still prohibits Stealth and Cautious Movement\.$/)
  const evidence = buildRulesEvidencePrompt(productionCorpus, question)
  for (const term of ['targeted state', 'impersonation state', 'cybermask']) {
    assert.ok(productionCorpus.chunks.some((chunk, index) => chunk.canonicalTerm === term
      && evidence.evidenceIds.has('C' + String(index + 1).padStart(4, '0'))), 'missing evidence: ' + term)
  }
}
for (const question of [
  'Can a Targeted model enter Impersonation State while in enemy LoF?',
  'Can a Targeted model enter Impersonation State while Immobilized-B?',
  'Can a Targeted model enter Impersonation State under a special scenario exception?',
  'Can a Targeted model enter Camouflaged State?',
  'Can a Targeted model use Stealth?',
  'Can a Targeted model enter Impersonation State and clear Targeted?',
]) assert.equal(context.verifiedRulesInteraction(question, corpus), null, question)
assert.match(prompt, /Targeted State is a persistent game state, not proof of current enemy LoF/)
assert.match(prompt, /Do not generalize this permission to Camouflaged State/)
console.log('Targeted/Impersonation: 7 direct no-AI answers, retained state effects, complete citations/evidence, untruncated Discord replies, and 6 exception fallbacks passed.')



const continuousCoverQuestions = [
  'when rolling a save from continuous damage, do you still roll with cover?',
  'if shot in cover with a continuous weapon do you get the bonus to armor on subsequent saves:',
  'if shot in cover with a continuous damage weapon do you get the bonus to armour on subsequent saves?',
  'Do you keep the cover bonus on subsequent continuous damage saves?',
  'Can I apply partial cover to repeated saving rolls from continuous damage?',
  'Does partial cover apply to continuous damage saving rolls?',
  'Does cover carry over to subsequent continuous damage saves?',
  'Do continuous damage saves benefit from partial cover?',
]
for (const question of continuousCoverQuestions) {
  const result = await retrieveRulesReference({ question, deepSeek: async () => { throw new Error('Continuous Damage/Cover correction must bypass AI') } })
  assert.equal(result.deepSeek.conclusion, 'YES', question)
  assert.equal(result.deepSeek.certainty, 'EVIDENCE-BOUNDED INTERPRETATION')
  assert.match(result.deepSeek.answer, /every subsequent Continuous Damage save/)
  assert.match(result.deepSeek.answer, /Template Weapons do not grant/)
  assert.equal(result.deepSeek.sources.length, 4)
  const interaction = fakeInteraction()
  interaction.options = { getString: () => question }
  await createRulesInteractionHandler({ logger: quietLogger })(interaction)
  assert.deepEqual(interaction.calls.map(call => call[0]), ['reply'], question)
  const details = fakeInteraction()
  details.isChatInputCommand = () => false
  details.customId = interaction.calls[0][1].components[0].components.find(b=>b.label==='Full Explanation').custom_id
  await createRulesInteractionHandler({ logger: quietLogger })(details)
  assert.equal(details.calls[0][1].flags,64)
  const rendered = details.calls[0][1].content.split('\n\n')[1]
  assert.ok(rendered.length <= 1024)
  assert.match(rendered, /Other rules that deny the cover bonus still apply\.$/)
}
for (const question of [
  'Does cover apply to continuous damage saving rolls from a flamethrower?',
  'Does cover apply to continuous damage saving rolls with No Cover?',
  'Does cover apply to continuous damage saving rolls under a special scenario exception?',
  'Does cover apply to continuous damage saving rolls and can I use Guts?',
  'Can I get cover on saves?',
]) assert.equal(context.verifiedRulesInteraction(question, corpus), null, question)
console.log('Continuous Damage/Cover: 8 no-AI direct replies, template exception, complete Discord output, and 5 unrelated/exception fallbacks passed.')

for (const question of continuousCoverQuestions.slice(0, 2)) {
  const evidence = buildRulesEvidencePrompt(productionCorpus, question)
  for (const term of ['cover', 'template weapons and equipment']) {
    assert.ok(productionCorpus.chunks.some((chunk, index) => chunk.canonicalTerm === term
      && evidence.evidenceIds.has('C' + String(index + 1).padStart(4, '0'))), 'missing Continuous Damage evidence: ' + term)
  }
  assert.match(evidence.text, /Cover grants \+3 to Saving Rolls/)
}
console.log('Cover and template exclusion evidence selected for both screenshot questions.')

for (const question of ['When do you get cover from height?', 'Does a trooper on a roof get cover against an enemy below?', 'Does an Impetuous model get cover from elevation?']) {
  const evidence = buildRulesEvidencePrompt(productionCorpus, question)
  const { entries } = JSON.parse(evidence.text.split('\n').at(-1))
  assert.ok(entries.some(entry => /in contact with a piece of scenery that partially obscures/.test(entry.text)), question)
  assert.match(evidence.text, /without a parapet and without being Prone/)
}
const heightResult = await context.retrieveRulesReference({ question: 'when do you get cover from height?' })
assert.equal(heightResult.deepSeek.conclusion, 'DEPENDS')
assert.equal(heightResult.deepSeek.sources.length, 2)
assert.ok(heightResult.deepSeek.sources.some(source => source.url.endsWith('#Line_of_Fire_and_Cover')))
console.log('Height cover regressions passed: conditional answer, roof contact, diagram citations, evidence retrieval and exception routing.')

const t2Questions = [
  'if you get crit by T2 and fail both saves, how many wounds do you take?',
  'If I get crit by T2 and fail both saving rolls, how many Wounds do I take?',
  'How many wounds do you take if you get crit by T2 and fail both saves?',
  'What happens when you are hit by a T2 critical and fail both saves?',
  'One T2 critical hit with both saves failed: how many wounds?',
]
for (const question of t2Questions) {
  const before = providerCalls
  const result = await context.retrieveRulesReference({ question })
  assert.equal(result.answerSource, 'VERIFIED_RULES', question)
  assert.equal(providerCalls, before, question)
  assert.match(result.deepSeek.answer, /^3 Wounds\./)
  assert.match(result.deepSeek.answer, /two Saving Rolls/)
  assert.match(result.deepSeek.answer, /extra Critical save inflicts only 1 Wound/)
  const rendered = JSON.stringify(context.formatRulesDiscordResponse(result))
  assert.doesNotMatch(rendered, /\*\*YES\*\*|\*\*INTERPRETATION\*\*|all three saves/)
  assert.match(rendered, /Verified official rules answer; no provider call/)
  assert.match(rendered, /T2_Ammunition/)
}
for (const question of [
  'T2 critical, I fail only one save. How many wounds?',
  'Two T2 critical hits and both saves fail: how many wounds?',
  'If you get crit by T2 and fail both saves, how many wounds do you take with Immunity?',
  'If you get crit by T2 and fail both saves, how many wounds do you take and can I use NWI?',
]) assert.equal((await context.retrieveRulesReference({ question })).fallback, true, question)
for (const question of [...t2Questions, 'T2 crit with Immunity: what happens?']) {
  const evidence = buildRulesEvidencePrompt(productionCorpus, question, { maxEvidenceCharacters: 1000 })
  const { entries } = JSON.parse(evidence.text.split('\n').at(-1))
  assert.equal(entries[0].section, 'T2 AMMUNITION — SAVING ROLLS AND CRITICALS')
  assert.match(entries[0].text, /only 1 additional Wound/)
  assert.match(entries[0].text, /Saving Roll per hit/)
  assert.match(evidence.text, /two saves, not three/)
}
console.log('T2 regressions passed: exact report and paraphrases, two saves/three Wounds, no misleading YES, exception routing and complete prioritized evidence.')


// Impact-template splash: reproduce the actual report before provider/benchmark.
const pandoraQuestions = [
  'OK here is something that had me puzzled: A noctifer crits model A in F2F on a 6, the template goes down and splashes Pandora, who is around the corner. She declares dodge, rolls like a 14. What happens? Does the -6 makes her unhittable? we ended up playing she gets away scot-free',
  'A Noctifer crits model A on a 6. The template splashes Pandora around the corner. She Dodges and rolls 14. Does her Dodge -6 make her unhittable?',
]
for (const question of pandoraQuestions) {
  const before = providerCalls
  const result = await context.retrieveRulesReference({ question })
  assert.equal(result.answerSource, 'VERIFIED_RULES')
  assert.equal(providerCalls, before)
  assert.match(result.deepSeek.answer, /^Pandora is hit/)
  assert.match(result.deepSeek.answer, /Dodges on 9; her 14 fails/)
  assert.match(result.deepSeek.answer, /rolled 6 stays 6/)
  assert.match(result.deepSeek.answer, /no extra Critical save/)
  assert.match(result.deepSeek.answer, /scenery blocks LoF from the Blast Focus/)
  const payload = context.formatRulesDiscordResponse(result)
  const rendered = payload.embeds[0].fields.find(field => field.name === 'ANSWER').value
  assert.match(rendered, /Playing her as escaping/)
  assert.ok(rendered.length <= 1024)
  assert.match(JSON.stringify(payload), /Impact_Template_Weapons/)
  assert.match(JSON.stringify(payload), /Template_Weapons_and_Equipment/)
}
// Do not apply the fixed numerical answer to changed rolls/targets/exceptions.
for (const question of [
  pandoraQuestions[1].replace('rolls 14', 'rolls 8'),
  pandoraQuestions[1].replace('model A', 'Pandora'),
  pandoraQuestions[1] + ' What if a scenario grants her +6 PH?',
  'Does Pandora Dodge a direct template automatically with Dodge -6?',
]) assert.equal((await context.retrieveRulesReference({ question })).fallback, true, question)
// The controlling clauses survive a small evidence budget for new phrasings.
for (const question of [
  ...pandoraQuestions,
  'Does Dodge (-6) on a secondary target modify an impact template attack?',
  'Does a template critical also crit the splash targets?',
]) {
  const evidence = buildRulesEvidencePrompt(productionCorpus, question, { maxEvidenceCharacters: 2400 })
  const { entries } = JSON.parse(evidence.text.split('\n').at(-1))
  assert.equal(entries[0].section, 'IMPACT TEMPLATES — MAIN TARGET MODIFIERS')
  assert.ok(entries.some(entry => entry.section === 'TEMPLATE WEAPONS — CRITICALS AND SECONDARY TARGETS'))
  assert.match(entries[0].text, /All MODs.*Main Target/)
  assert.match(evidence.text, /never turn a rolled 6 into 0/)
  assert.match(evidence.text, /her 14 fails/)
}
console.log('Impact-template regressions passed: Pandora report, unchanged die, PH-3, ordinary splash hit, blast obstruction, exception routing and prioritized evidence.')

// Both reports and close paraphrases must bypass the provider and fit Discord.
for (const question of [
  cases.at(-2)[0], cases.at(-1)[0],
  'What shape does an HRL blast make when the target is airborne?',
  'Does a circular template expand downward when a target is jumping?',
]) {
  const before = providerCalls
  const result = await context.retrieveRulesReference({ question })
  assert.equal(providerCalls, before)
  assert.equal(result.answerSource, 'EVIDENCE_BOUNDED_RULES')
  assert.equal(result.deepSeek.interpretationRequired, true)
  assert.match(result.deepSeek.answer, /underside.*base/)
  assert.match(result.deepSeek.answer, /without a second hemisphere below/)
  assert.match(result.deepSeek.answer, /rules do not explicitly illustrate/)
  const payload = context.formatRulesDiscordResponse(result)
  const field = payload.embeds[0].fields.find(field => field.name === 'ANSWER')
  assert.match(field.value, /direction is an interpretation/)
  assert.ok(field.value.length <= 1024 && !field.value.endsWith('…'))
  assert.equal(result.deepSeek.sources.length, 3)
}
for (const question of [
  'What shape does a Smoke template form in mid air?',
  'Does an Eclipse template expand downward in mid air?',
  'What shape does a direct template form when jumping?',
  'What shape does a template form in mid air when Pandora declares Dodge?',
]) assert.equal(context.verifiedRulesInteraction(question, corpus), null, question)
assert.match(await readFile(new URL('bot/deepseek-rules.mjs', root), 'utf8'), /hemisphere \(dome\), not a cylinder or prism/)
console.log('Airborne templates: both reports, paraphrases, interpretation label, complete Discord output, diagram citation and exception guards passed.')
