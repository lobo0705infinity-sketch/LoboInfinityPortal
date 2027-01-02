import {clarifyAutomatic,withAutomaticRules,automaticPolicy,automaticScope,missesAutomaticEffect} from './rules-automatic.mjs'
import { withWeaponEvidence, reactiveTargetlessUse } from './weapon-traits.mjs'
import { readFile, writeFile, mkdir, rename } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { normalizeRuleText, searchRules } from './infinity-rules-service.mjs'
import { formatRulesModelContext, publicRulesModelResolution, rulesModelSearchTerms } from './rules-model-context.mjs'
import { formatTerminologyContext, resolveRulesTerminology, selectTerminologyEvidence } from './rules-terminology.mjs'

const DEFAULT_USAGE_PATH = resolve(import.meta.dirname, '..', '.tmp', 'deepseek-rules-usage.json')
const V4_PRO_PRICING = Object.freeze({
  offPeak: { cacheHitInput: 0.022, cacheMissInput: 0.66, output: 1.98 },
  peak: { cacheHitInput: 0.044, cacheMissInput: 1.32, output: 3.96 },
})
const DEEPSEEK_RULES_MODEL = 'deepseek-v4-pro'
export const OPENAI_RULES_MODEL='gpt-5.4-mini'
export const RULES_AI_POLICY_VERSION='grounded-citations-v16-definite-sequences'
const MAX_OUTPUT_TOKENS = 8000
const REQUEST_TIMEOUT_MS = 60000
const ESTIMATED_TOKENS_PER_CHARACTER = 0.3
const MAX_EVIDENCE_CHARACTERS = 60000

// Bind pronouns and counterfactuals to the event being tested, without
// supplying an answer or changing the text used for evidence retrieval.
function groupPermission(question){
  return /\b(?:fire[ -]?team|linked|coordinated|peripherals?|team members)\b/i.test(question) &&
    /\b(?:the rest|others?|remaining|everyone|all members|whole team)\b/i.test(question) &&
    /\b(?:can|may|do|does|gets? to|allowed)\b/i.test(question)
}
export function scenarioScope(question) {
  const notes=[]
  if(groupPermission(question)) notes.push('Evaluate the group entitlement first. The question is whether the stated trigger BY ITSELF gives the other members the requested action at the stated step. Classify that as BINARY whenever decidable. Individual abilities or alternative actions must be explained separately and do not change what the trigger alone grants. Distinguish the named action from other ways to achieve a similar effect. For every legal choice explain which later steps remain available or are lost.')
  const reaction=/\b(?:aros?|reactive|reacting|react|reaction)\b/i.test(question)
  const prior=/\b(?:was|were) going to\b|\bwould have\b|\b(?:intended|proposed|original) (?:spot|point|position|target|location|path|landing)\b/i.test(question)
  const failed=/\b(?:fail(?:s|ed|ure)?|miss(?:es|ed)?|cancel(?:s|led|ed)?|unsuccessful)\b/i.test(question)
  if (reaction) notes.push('For each proposed weapon make two independent checks: (1) is there an opportunity to react, (2) is that specific weapon legal in that reaction? Both must pass. Assume a valid opportunity when testing whether a weapon restriction independently prevents use. A trigger never by itself satisfies a weapon requirement. Keep facts in the question fixed. Check every clause of the final answer for contradiction with those requirements.')
  if (reactiveTargetlessUse(question)) notes.push('Check Targetless in the supplied evidence. Identify whose sight to whom is missing. Test the proposed use against that restriction even if another reaction is available. If the stated facts settle legality, classify BINARY. Explain the effect of each relevant trait and distinguish the chosen point from the activating figure.')
  if (reaction) notes.push('Distinguish the active skill user from the reactive opponent. In an ARO question the reacting figure is a different trooper from the one performing the triggering action. Bind "the user", "the Trooper" and self-exemptions in a skill description to that skill owner. Do not apply a self-exemption to a bystander. Check separate reactions, including any relevant modifiers.')
  if (prior && failed && !/\b(?:what if|both cases|compare|alternatively|or if)\b/i.test(question)) {
    notes.push('The question describes a failed action and a prospective event. The precise question to answer is: Does the ORIGINAL prospective event BY ITSELF suffice for the requested outcome after the failure? Evaluate that event only. Whether a different event at the new position independently triggers the same outcome is outside the question. Do not put that in materialAmbiguities. State the ruling on the original event in the first sentence, then explain the actual sequence and any independent triggers. Use a binary conclusion if the original event alone can be evaluated.')
  }
  return notes.length?'Scenario scope for this question: '+notes.join(' '):''
}

// Keep the raw question for retrieval, history and cache keys. Clarify
// the referents of prospective vs actual coverage in the provider request.
export function scopedQuestion(question) {
  const prospective=/\b(?:was|were) going to (?:hit|affect|cover)|\bwould have (?:hit|affected|covered)/i
  const failed=/\b(?:fails?|failed|failure|missed|cancelled)\b/i
  if (groupPermission(question) && !/\b(?:templates?|blast|area of effect)\b/i.test(question)) {
    const clarify = /\b(?:normal move|first move|move their first movement|move as (?:the|their) first)\b/i.test(question) && /\bfirst\b/i.test(question)
      ? ' The requested action is a normal Move as the first Skill. Account for each alternative and state explicitly whether the member can take a second Skill after each one.' : ''
    return question+'\nScope: Does that action alone entitle the remaining members to the requested action? Begin with Yes or No based on the evidence, then explain exceptions and consequences.'+clarify
  }
  if (!/\b(?:templates?|blast|area of effect)\b/i.test(question)) return question
  if (prospective.test(question) && failed.test(question) && !/\b(?:still hits|also hits|actually hit|both|or if|final position)\b/i.test(question)) {
    return question+'\nPrecise scope: Evaluate only the proposed coverage before the failed roll. Can the reacting opponent claim this reaction SOLELY from being inside the projected area at the originally intended point? Do not assume coverage at a different point. Explain whether an actual template existed there when reactions were checked. If the final area differs, discuss it separately.'
  }
  if (/\bmy (?:trooper|model|unit) is (?:under|inside|covered by)\b/i.test(question) &&
      /\bcan i (?:declare )?dodge\b/i.test(question) && !/\b(?:my own|my attack|self|attacking|active turn)\b/i.test(question))
    return question+'\nEvaluate my model as the opposing defender under the actual template, a separate model from the attacker. State this scope explicitly. Does the affected defender have the reaction?'
  return question
}


// Supplement incomplete or interleaved PDF columns with scoped official wiki summaries.
// Keep the same evidence IDs in retrieval, validation, retries and citation rendering.
function interactionCorpus(input,q) {
  const corpus=withWeaponEvidence(withAutomaticRules(input,q),q)
  if(corpus.interactionSources || !corpus.manifest.sources.some(s=>s.id==='infinity-rules-n5.3'))return corpus
  const extra=[]
  function source(section,page,slug,text){
    extra.push({section,headings:[section],sourceId:'infinity-rules-n5.3',scope:'CORE',authority:1,
      pdfPage:page,printedPage:String(page),exampleUrl:'https://infinitythewiki.com/'+slug,text,interactionClause:true})
  }
  if(/\b(?:ancillar(?:y|ies))\b/i.test(q))
    source('Peripheral (Ancillary)',107,'Peripheral','Ancillary subtype only. An Ancillary starts off-table. Its Controller may deploy it using Place Deployable. The Controller is eligible for Fireteams and Coordinated Orders while the Ancillary is undeployed, Disconnected or in a Null State. Deployment or cancellation of the relevant disabling state automatically removes the Controller from the Fireteam. An active, connected Ancillary on the table prevents that membership. On later activations they activate together, without an operating distance limit.')
  if(/\b(?:fire[ -]?teams?|links?|linked|ft)\b/i.test(q)){
    source('Fireteam Integrity',134,'Fireteam_Integrity','A member leaving and cancellation of the Fireteam are separate events. The Fireteam is automatically cancelled if its Leader leaves, if the Leader becomes a Peripheral Controller, or if only one member remains. Other cancellation conditions also apply.')
    if(!/\breactive turn\b/i.test(q))source('Fireteams in the Active Turn',132,'Fireteams_in_the_Active_Turn','During a Fireteam Order, members perform Movement-labelled Skills and Reset together. For other Skills the Leader performs the Skill and the remaining members Idle, subject to specific exceptions.')
  }
  if(/\bancillar(?:y|ies)\b/i.test(q) && /deploy|place|put/i.test(q))
    source('Place Deployable',82,'Place_Deployable','For a Peripheral (Ancillary), the user places the model in Silhouette contact without rolling at the Conclusion of the Order. Placement must satisfy deployment restrictions. The new Peripheral cannot be targeted by AROs during that Order and can be used in subsequent Orders.')
  return {...corpus,interactionSources:true,chunks:corpus.chunks.concat(extra)}
}

// Prefer explicitly named variants, then follow a bounded set of changes to
// their governing conditions. Lexical matches select evidence, never verdicts.
function interactionEvidence(chunks,asked,terms){
  const score=(s,set)=>[...terms(s)].filter(w=>set.has(w)).length
  const candidates=chunks.filter(c=>!c.requiresGroupJump && !c.interactionClause)
  const direct=candidates.map(c=>{
    const title=[c.canonicalTerm,c.section,...(c.headings||[])].filter(Boolean).join(' ')
    const n=score(title,asked)
    return {c,n:n?3*n+Number(/\b(?:except|unless|instead|only if|however|restriction)\b/i.test(c.text)):0}
  }).filter(x=>x.n>=4).sort((a,b)=>b.n-a.n).slice(0,4).map(x=>x.c)
  const changes=new Set()
  for(const c of [...chunks.filter(c=>c.interactionClause),...direct])
    for(const m of c.text.matchAll(/\b(?:enter\w*|become\w*|leave\w*|cancel\w*|remove\w*|replace\w*|activat\w*)\s+([^.!?\n]{3,85})/gi))
      for(const w of terms(m[1]))if(!asked.has(w)&&w.length>=5)changes.add(w)
  const next=changes.size?candidates.filter(c=>!direct.includes(c)&&/\b(?:if|when|whenever|automatically|cancellation)\b/i.test(c.text))
    .map(c=>({c,n:score(c.canonicalTerm||c.section,changes),related:score(c.text,asked)}))
    .filter(x=>x.n&&x.related).sort((a,b)=>b.n-a.n||b.related-a.related).slice(0,2).map(x=>x.c):[]
  return [...direct,...next]
}

export function buildRulesEvidencePrompt(corpus, question, { limit = 18, maxEvidenceCharacters = MAX_EVIDENCE_CHARACTERS, modelResolution = null } = {}) {
  if (!corpus?.manifest?.sources?.length || !corpus?.chunks?.length) throw new Error('The complete rules corpus is unavailable.')
  corpus = interactionCorpus(corpus,question)
  const sources = corpus.manifest.sources.map((source) => ({ id: source.id, title: source.title, version: source.version, officialUrl: source.officialUrl }))
  const searchable = corpus.chunks.map((chunk) => chunk.normalized ? chunk : { ...chunk, normalized: normalizeRuleText(`${chunk.section || ''} ${(chunk.headings || []).join(' ')} ${chunk.text || ''}`), headings: chunk.headings || [], authority: chunk.authority ?? 99, scope: chunk.scope || 'CORE' })
  const terminology = resolveRulesTerminology(corpus, question)
  const modelSearchTerms = rulesModelSearchTerms(modelResolution)
  const searchTerms = [...new Set([...terminology.searchTerms, ...modelSearchTerms])]
  const ranked = searchRules(searchable, terminology.correctedQuestion || question, { limit, extraAliases: searchTerms })
  const key = (chunk) => `${chunk.sourceId}:${chunk.pdfPage}:${chunk.text}`
  const originals = new Map(corpus.chunks.map((chunk, index) => [key(chunk), { chunk, index }]))
  const selected = new Map()
  const add = (candidate) => { const original = originals.get(key(candidate)); if (original && (!original.chunk.requiresGroupJump || groupJump)) selected.set(original.index, original.chunk) }
  // Reserve space before broad page expansion, including compact retries.
  // A heading or tagged example is a candidate, never proof of applicability.
  const terms = value => new Set(normalizeRuleText(value).split(/[^a-z0-9+]+/)
    .map(t => t.replace(/s$/, '')).filter(t => t.length >= 3 && !/^(the|and|can|doe|that|what|how|when|with|for|thi|from|trooper|skill|order|declare|example)$/.test(t)))
  const asked = terms(terminology.correctedQuestion || question)
  const examples = searchable.filter(c => c.structuredBlockTypes?.includes('EXAMPLE') ||
    /\b(?:examples?|ejemplos?)\b/i.test([c.section,...(c.headings || [])].join(' ')) ||
    /^\s*(?:example|ejemplo)\b/im.test(c.text))
  const groupJump = /\bjump(?:s|ing)?\b|\bsuperjump(?:s|ing)?\b/i.test(question) &&
    /\b(?:fire[ -]?teams?|ft|links?|linked|coordinated|peripherals?|multiple troopers|controllers?)\b/i.test(question)
  if(/\b(?:door(?:ways?)?s?|gates?|access width|access points?)\b/i.test(question)){
    corpus.chunks.filter(c=>/access width|narrow gate/i.test(c.text)||['dodge','general movement rules'].includes(c.canonicalTerm)).forEach(add)
  }
  corpus.automaticContext?.evidence.forEach(add)
  corpus.chunks.filter(c=>c.weaponEvidence).forEach(add)
  corpus.chunks.filter(c=>c.interactionClause).forEach(add)
  const priorityExamples = examples.filter(c => !c.requiresGroupJump || groupJump).map(c => {
    const heading = terms([c.section,...(c.headings || [])].join(' '))
    const body = terms(c.text.split(/^\s*(?:example|ejemplo)\b/im).at(-1))
    const hits = [...asked].filter(t => heading.has(t) || body.has(t))
    const score = hits.reduce((n,t) => n + (heading.has(t) ? 3 : 1), 0)
    return {c, score, matches: (hits.length >= 2 && hits.some(t => heading.has(t)) && (c.structuredBlockTypes?.includes('EXAMPLE') || /example|ejemplo/i.test(c.section) || ranked.some(r => key(r) === key(c)))) || (hits.length === 1 && heading.has(hits[0]) && ranked.some(r => key(r) === key(c)))}
  }).filter(x => x.matches).sort((a,b) => b.score-a.score).slice(0,2)
  // Keep all required clauses in the compact window for compound questions.
  const reserveClauses = /\bt2\b|\bcautious mov|\bhidden[ -]deployment|\bberserk\b/i.test(question)
  const titled = c => /\b(?:example|ejemplo)s?\b/i.test(c.section)
  if (!reserveClauses) priorityExamples.filter(x => titled(x.c)).forEach(x => add(x.c))
  // The restored Super-Jump rule was being lost to ordinary Jump and Aerial
  // matches. Reserve the governing clauses before all lexical/page expansion,
  // including on the compact retry path and compound/profile-specific cases.
  const superJumpQuestion = /\bsuper[ -]?jump\b/i.test(question)
  const berserkJumpQuestion = /\bberserk\b/i.test(question) && /\b(?:super[ -]?)?jump(?:ing)?\b/i.test(question)
  if (superJumpQuestion || berserkJumpQuestion) {
    const governing = [
      ...(berserkJumpQuestion ? [['berserk',86]] : []),
      ['super-jump',113], ['jump',34],
      ...(berserkJumpQuestion || /\bcc attack\b|close combat|melee/i.test(question) ? [['cc attack',51]] : []),
    ]
    for (const [term,page] of governing) {
      const chunk = corpus.chunks.find(c => c.sourceId === 'infinity-rules-n5.3' && c.canonicalTerm === term && c.pdfPage === page)
      if (chunk) add(chunk)
    }
  }
  // Preserve the specific REMEMBER before page expansion; both the generic
  // Hidden Deployment ARO rule and its separate Marker re-entry exception
  // must be considered, rather than treating either as unrestricted reveal.
  const cautiousQuestion = /\bcautious\s+mov(?:ement|e)\b/i.test(question)
  const hiddenQuestion = /\bhidden[ -]deployment(?: state)?\b/i.test(question)
  if (cautiousQuestion || hiddenQuestion) {
    const governing = [
      ...(cautiousQuestion ? ['CAUTIOUS MOVEMENT'] : []),
      ...(hiddenQuestion ? ['HIDDEN DEPLOYMENT STATE — EFFECTS','HIDDEN DEPLOYMENT STATE — CANCELLATION'] : []),
    ]
    for (const section of governing) {
      const chunk = corpus.chunks.find(c => c.sourceId === 'infinity-rules-n5.3' && c.section === section)
      if (chunk) add(chunk)
    }
  }
  // Keep the main-target modifier and splash-critical exceptions together.
  // Model names and generic Dodge hits otherwise crowd out the impact rules.
  if (/\btemplate\b|\bsplash(?:es|ed)?\b|\bblast\b/i.test(question)) {
    corpus.chunks.filter(chunk => ['IMPACT TEMPLATES — MAIN TARGET MODIFIERS', 'TEMPLATE WEAPONS — CRITICALS AND SECONDARY TARGETS', 'MODIFIERS EXPLAINED'].includes(chunk.section)).forEach(add)
  }
  // Mine Dispenser incorporates Drop Bears BS Mode, including placement limits.
  // Select the whole dependency chain before lexical hits consume the budget.
  if (/\bmine dispenser\b|\bdrop bears?\b/i.test(question)) {
    corpus.chunks.filter(chunk => ['mine dispenser', 'drop bears', 'mines'].includes(chunk.canonicalTerm)).forEach(add)
  }
  // The bounded PDF excerpt ends at the T2 heading. Prioritize the restored
  // complete clause, including its exception for the extra Critical save.
  if (/\bt2\b/i.test(question)) {
    corpus.chunks.filter(chunk => chunk.canonicalTerm === 't2 ammunition').forEach(add)
  }
  priorityExamples.forEach(x => add(x.c))
  // PDF text extraction dropped the main E/M effects clause. Keep its restored
  // excerpt and the relevant state/deployable clauses together for these questions.
  const emWeapon = /\b(?:e\s*[/-]?\s*m(?:itter|arat)?|electromagnetic|blitzen|zapper)\b/i.test(question)
  const nwi = /\bnwi\b|\bno[ -]wound incapacitation\b/i.test(question)
  const shockInteraction = (emWeapon && nwi) || (/\bshock\b/i.test(question)
    && (emWeapon || nwi || /\bwounds?\b|\bnon[- ]?lethal\b/i.test(question)))
  if (emWeapon) {
    const terms = new Set(['electromagnetic (e/m) ammunition', 'isolated state'])
    if (/deployable|mine|repeater|fastpanda/i.test(question)) terms.add('deployable')
    if (/destroy|damage|wound|normal|combined|n\s*\+\s*e\s*\/\s*m/i.test(question)) terms.add('combined ammunition')
    corpus.chunks.filter((chunk) => chunk.sourceId === 'infinity-rules-n5.3' && terms.has(chunk.canonicalTerm)).forEach(add)
  }
  if (shockInteraction) {
    // The PDF columns split the Wound and state clauses. Keep both, even in the smaller retry prompt.
    const sections = new Set(['SHOCK AMMUNITION', 'NO WOUND INCAPACITATION', 'NON-LETHAL', 'IMMUNITY', 'MODIFIERS EXPLAINED', 'COMBINED AMMUNITION'])
    if (emWeapon) sections.add('WEAPON CHART — E/M CARBINE')
    corpus.chunks.filter(chunk => chunk.sourceId === 'infinity-rules-n5.3' && sections.has(chunk.section)).forEach(add)
  }
  // The complete Cover definition must survive the evidence limit even when
  // terminology retrieval returns numerous unrelated mentions of cover.
  if (/\bcover\b/i.test(question) && /height|elevat|higher|high ground|roof|platform|prone/i.test(question)) {
    corpus.chunks.filter(chunk => chunk.section === 'COVER — CONTACT AND OBSCURATION').forEach(add)
  }
  // Keep the restored state effects and program requirements ahead of noisy page matches.
  if (/\bstunned\b/i.test(question)) {
    const sections = ['STUNNED STATE — EFFECTS']
    if (/\bcyber ?mask\b/i.test(question)) sections.push('CYBERMASK')
    corpus.chunks.filter(chunk => sections.includes(chunk.section)).forEach(add)
  }
  // State effects and the survival exceptions are on separate PDF pages.
  const stateQuestion = normalizeRuleText(question).replace(/\buncon(?:cious|sious|scius|scous)\b/g, 'unconscious')
  const stateTerms = new Set()
  if (/\bunconscious\b|\bdogged\b/.test(stateQuestion) || nwi) stateTerms.add('unconscious state')
  if (/\bdisconnected\b/.test(stateQuestion)) stateTerms.add('disconnected state')
  if (stateTerms.size) {
    if (/\bmim(?:etism)?\b/.test(stateQuestion)) stateTerms.add('mimetism')
    if (/\bdogged\b/.test(stateQuestion)) stateTerms.add('dogged')
    if (nwi) stateTerms.add('no wound incapacitation')
    corpus.chunks.filter(chunk => chunk.sourceId === 'infinity-rules-n5.3'
      && stateTerms.has(chunk.canonicalTerm)
      && (chunk.section === chunk.canonicalTerm.toUpperCase() || chunk.canonicalTerm === 'mimetism')).forEach(add)
  }
  // Select evidence for every confidently resolved concept and dependency.
  // Reserve named rules and companion text from the same source, even
  // when a canonical column extraction omits a requirement or exception.
  const phrase = value => ' '+normalizeRuleText(value).replace(/[^a-z0-9]+/g,' ').trim()+' '
  const queries = [question,terminology.correctedQuestion].filter(Boolean).map(phrase)
  const named = corpus.chunks.filter(c => c.canonicalTerm && phrase(c.canonicalTerm).trim().length >= 3 &&
    queries.some(q => q.includes(phrase(c.canonicalTerm))))
    .sort((a,b)=>b.canonicalTerm.length-a.canonicalTerm.length)
  for (const c of named) add(c)
  const pages = new Set(named.map(c=>c.sourceId+':'+c.pdfPage))
  for (const c of corpus.chunks) {
    if (!c.canonicalTerm && pages.has(c.sourceId+':'+c.pdfPage) &&
        /\b(?:after|before|when|unless|instead|except|requirements|fails?|successful|remember)\b/i.test(c.text)) add(c)
  }
  selectTerminologyEvidence(corpus, terminology).forEach(add)
  // Select the restored permission for informal break/disband/link wording.
  if (/\b(?:fireteams?|link(?:ed)? teams?|links?)\b/i.test(question) && /\b(?:break|cancel\w*|disband\w*|dissolv\w*|voluntar\w*)\b/i.test(question)) {
    corpus.chunks.filter((chunk) => chunk.section === 'FIRETEAM INTEGRITY — VOLUNTARY CANCELLATION').forEach(add)
  }
  // Baggage's automatic States Phase effect is distinct from declaring Reload.
  // Restore/select its controlling clauses before the noisy two-column PDF pages.
  if (/\bbaggage\b|\breload\b|\breplenish/i.test(question)) {
    const terms = new Set(['baggage', 'reload', 'unloaded state', 'camouflaged state'])
    corpus.chunks.filter((chunk) => terms.has(chunk.canonicalTerm))
      .sort((a, b) => Number(terms.has(normalizeRuleText(b.section))) - Number(terms.has(normalizeRuleText(a.section))))
      .forEach(add)
  }
  // Keep both controlling rules together for Mine/Engaged timing questions.
  // Ranking either in isolation can omit the friendly-fire restriction.
  if (/\bmines?\b/i.test(question) && /engag|melee|close combat|base contact|silhouette contact|b2b|hand.to.hand/i.test(question)) {
    corpus.chunks.filter((chunk) => ['mines', 'template weapons into close combat'].includes(chunk.canonicalTerm)).forEach(add)
  }
  // Activate every controlling clause for the interactions whose individual
  // fragments are easily confused by lexical retrieval.
  const interactionTerms = new Set()
  if (/\b(?:my|our|your|own|allied|friendly)\b/i.test(question)
    && /\b(?:mines?|repeaters?|deployables?)\b/i.test(question)
    && /\b(?:attack|target|shoot|kill|destroy|template|blast|missile)\b/i.test(question)) {
    for (const term of ['attack', 'alignment', 'ally', 'deployable', 'template weapons and equipment', 'area of effect']) interactionTerms.add(term)
  }
  if (/\bcover\b/i.test(question) && /height|elevat|higher|high ground|roof|platform|prone/i.test(question)) {
    ;['cover', 'partial cover', 'line of fire', 'prone state', 'no cover', 'climb'].forEach(term => interactionTerms.add(term))
  }
  if (/\bcontinuous(?: damage)?\b/i.test(question) && /\bcover\b/i.test(question)) {
    ;['continuous damage', 'cover', 'saving roll', 'template weapons and equipment'].forEach(term => interactionTerms.add(term))
  }
  if (/\btargeted\b/i.test(question) && /impersonat|cyber ?mask|\bimp[- ]?[12]\b/i.test(question)) {
    ;['targeted state', 'impersonation state', 'cybermask'].forEach((term) => interactionTerms.add(term))
  }
  if (/cautious\s+mov(?:e|ement)/i.test(question) && /impersonat|\bimp[- ]?[12]\b/i.test(question)) {
    ;['cautious movement', 'impersonation state', 'stealth'].forEach((term) => interactionTerms.add(term))
  }
  if (/\bnfb\b|negative feedback|cybermask|cyber mask/i.test(question)) {
    ;['negative feedback', 'cybermask', 'impersonation state', 'mimetism', 'discover'].forEach((term) => interactionTerms.add(term))
  }
  if (/nanoscreen|vitroferro|no cover/i.test(question)) {
    ;['nanoscreen', 'no cover', 'deployable cover', 'cover', 'partial cover'].forEach((term) => interactionTerms.add(term))
  }
  if (/\bpossess(?:ed|ion)?\b|\btotal control\b/i.test(question)) {
    ;['possessed state', 'total control', 'engineer'].forEach((term) => interactionTerms.add(term))
  }
  if (/speculative/i.test(question) && /dodg/i.test(question)) {
    ;['speculative attack', 'dodge', 'modifiers', 'modifiers explained'].forEach((term) => interactionTerms.add(term))
  }
  if (/immobili[sz]|\bimm[- ]?[ab]\b/i.test(question)) {
    ;['immobilized-a state', 'immobilized-b state', 'dodge', 'reset'].forEach((term) => interactionTerms.add(term))
  }
  if (/transmut|replac|immobili[sz]|\bimm[- ]?a\b/i.test(question)) {
    ;['replacing game elements', 'transmutation', 'immobilized-a state'].forEach((term) => interactionTerms.add(term))
  }
  if (/white noise/i.test(question)) {
    ;['white noise', 'white noise zone', 'visibility conditions', 'visibility zones', 'multispectral visor', 'discover', 'bs attack'].forEach((term) => interactionTerms.add(term))
  }
  interactionEvidence(searchable,asked,terms).forEach(add)
  // Reserve the governing clauses before broad heading matches consume the budget.
  corpus.chunks.filter(chunk => interactionTerms.has(chunk.canonicalTerm)).forEach(add)
  corpus.chunks.filter((chunk) => [...interactionTerms].some((term) => normalizeRuleText((chunk.headings || []).join(' ')).includes(term))).forEach(add)
  // Reserve evidence for the governing state and exceptions before generic lexical hits.
  const dependencies = [
    [/\b(unconscious|dogged|nwi|no wound incapacitation)\b/i,['unconscious state','unconscious','dogged','no wound incapacitation','automatic skills']],
    [/\b(stealth|sixth sense)\b/i,['stealth','sixth sense','aro']],
    [/\b(firewall|repeater|zero pain)\b/i,['firewall','repeater','zero pain','hacking area']],
    [/\b(delaying|delay|hidden deployment)\b/i,['hidden deployment state','camouflaged state','aro']],
    [/\b(mines?|dodge|reset)\b/i,['order expenditure sequence','all at once','dodge','mines','reset']],
  ]
  for(const [pattern,terms] of dependencies) if(pattern.test(question))
    for(const term of terms) corpus.chunks.filter(c=>c.canonicalTerm===term||normalizeRuleText(c.section||'')===term).slice(0,2).forEach(add)
  ranked.slice(0, 10).forEach((candidate) => {
    add(candidate)
    corpus.chunks.filter((chunk) => chunk.sourceId === candidate.sourceId && chunk.pdfPage === candidate.pdfPage).forEach(add)
  })
  ranked.slice(0, 5).forEach((candidate) => corpus.chunks.filter((chunk) => chunk.sourceId === candidate.sourceId && Math.abs(chunk.pdfPage - candidate.pdfPage) === 1).forEach(add))
  ranked.forEach(add)
  const entries = []
  let characters = 0
  for (const [index, chunk] of selected) {
    if (characters + String(chunk.text || '').length > maxEvidenceCharacters && entries.length >= Math.min(12, limit)) continue
    characters += String(chunk.text || '').length
    entries.push({
    id: `C${String(index + 1).padStart(4, '0')}`,
    sourceId: chunk.sourceId,
    page: chunk.exampleUrl ? 'Wiki' : chunk.printedPage || `PDF ${chunk.pdfPage}`,
    section: chunk.section,
    text: chunk.canonicalTerm==='combat jump' && chunk.sourceId==='infinity-rules-n5.3' && chunk.text.includes('Combat Jump (Explosion)')
      ? chunk.text+'\nOfficial wiki summary for missing column text (https://infinitythewiki.com/Combat_Jump): After the PH roll, center the Explosion direct template on the final base position, including after relocation on failure.'
      : chunk.text,
    })
  }
  if (!entries.length) throw new Error('No relevant rules evidence was found.')
  const text = [
    'You are the rules assistant for Corvus Belli Infinity. A deterministic search selected the official evidence below; the search did not answer or interpret the question.',
    'Derive every rules conclusion from the official rules evidence only. You may use the separately labeled official Army model context only as factual profile data about a named model. Apply FAQ precedence and ITS rules only in ITS contexts.',
    /\b(?:door(?:ways?)?s?|gates?|access width|access points?)\b/i.test(question)?'For scenery access, apply the access width and movement rules. Explain each access category if unspecified. Incidental scenery descriptions do not prevent giving the conditional rule.':'',
    automaticPolicy,
    'For every interaction, identify the specific rule, variant and exceptions for each participant. Apply applicable FAQ corrections and explicit overrides before general mechanics. Trace the actual sequence of declarations, eligibility checks, rolls, placement and effects in the order prescribed by those rules. On failure distinguish an already valid reaction from a trigger that never occurred. Cite the controlling timing clause. Give a definite answer when the supplied facts settle it. For genuinely missing facts identify exactly which fact changes the result. Never fill a truncated clause by guessing.',
    'Lead with the actionable ruling. State any assumption that changes it. Check FAQs, active and reactive timing, automatic skills, states, cancellation, and specific exceptions together. Distinguish who owns equipment from who uses it. Explain both branches of ambiguous questions. Cite the governing exception. If evidence is missing, say so and avoid a categorical guess.',
    corpus.deskLanguage==='es' ? 'Write answer prose in Spanish. Preserve all JSON keys, enums, and source IDs.' : 'Write answer prose in English.',
    formatTerminologyContext(terminology),
    formatRulesModelContext(modelResolution),
    shockInteraction ? 'Check the firing mode, who has BS Attack (Shock), the target’s profile VITA or STR and Immunity, and whether it was already in NWI. Resolve added ammunition on the same saves. Distinguish the Wound prevented by Non-Lethal from the separate Shock effect triggered by a failed save against an existing Unconscious State. Label the combined E/M, Shock and NWI ruling as an interpretation of the cited rules.' : '',
    modelResolution?.models?.length ? 'A model name does not identify a single loadout unless the Army context lists exactly one loadout or the question explicitly identifies one. Alternate physical/state forms grouped beneath one loadout are not separate loadout choices. Use the initial/deployment form for Deployment Phase eligibility; when relevant facts differ between possible loadouts or current states, report DEPENDS and describe the differing outcomes.' : '',
    'Treat synonymous player wording, singular/plural forms, abbreviations, and unambiguous spelling corrections that resolve to the same official concepts consistently. Do not reinterpret a recognized official term as an ordinary adjective or generic noun.',
    'Targeted State is a persistent game state, not proof of current enemy LoF. Targeted does not itself prevent entering Impersonation State or using Cybermask. Check their normal activation requirements and any other stated restrictions; do not invent enemy LoF because the Trooper is Targeted. Entering Impersonation or using Cybermask does not cancel Targeted: its +3 Discover MOD and prohibitions on Stealth and Cautious Movement persist. Do not generalize this permission to Camouflaged State or other marker states without checking their own requirements.',
    'Partial Cover grants +3 to Saving Rolls as well as -3 to the attacker’s BS Roll. If it applied to the original attack, retain that Saving Roll MOD on subsequent Continuous Damage rolls; the Continuous Damage trait does not remove it. Template Weapons deny the Partial Cover Saving Roll MOD on both initial and repeated saves. Check any other stated cover-denying rule. This interaction follows from combining the rules; do not label it an explicit FAQ clarification. Never claim Cover only modifies the attack roll.',
    'For Cover from height, apply contact and obscuration to the roof or platform itself: the supporting surface can provide Partial Cover against an attacker below without a parapet and without being Prone. Height alone is not automatic Cover; if the attacker sees the whole Silhouette there is no Partial Cover from that surface. General when/how questions require explaining these conditions, not an unconditional NO. Check actual LoF geometry and any cover-denying rules, including No Cover and Climb. Do not invent a Prone-only elevation exception.',
    'Mine Dispenser uses Drop Bears in BS Mode, including its restriction on placing a mine with an enemy Camouflage Marker in its Trigger Area. Placement requires a valid, non-camouflaged enemy also in that area; otherwise it is prohibited. Targetless removes the need to target a Trooper, not placement restrictions. If that other enemy is unspecified, explain both outcomes. Total Cover is excluded from Trigger Area. Do not transfer the Intuitive Attack option of Deployable Mode to a Mine Dispenser BS Attack. A fired mine cannot detonate during the same Order. Cite the Mine Dispenser and Drop Bears dependency, not just Camouflaged State.',
    'For ordinary circular blast templates, the official geometry diagram shows a hemisphere (dome), not a cylinder or prism. Height equals radius; do not infer a constant-height cylinder from that sentence. Impact templates are centered on the underside of the main target’s base. Applying the illustrated upward dome to an airborne base is an interpretation, not an explicit airborne FAQ: label that direction EVIDENCE-BOUNDED INTERPRETATION. Do not invent a full sphere or downward hemisphere. Smoke, Eclipse and other specified exceptions require their own evidence.',
    'Read across every relevant rule and exception yourself. Do not ask the caller to search, retrieve, validate, or interpret rules for you.',
    berserkJumpQuestion ? 'Distinguish the declared Move in Berserk from Jump. Berserk is a single Long Skill consisting of Move and CC Attack, with combined MOV distance. Super-Jump changes Jump, not Move or the Berserk distance. A separate Super-Jump plus CC Attack order can be legal if the required Silhouette contact and all other requirements are met; it receives no Berserk bonuses. Short Jump uses first MOV plus 2 inches unless a bracketed variant replaces the bonus; Super-Jump as a Long Skill uses first MOV plus 4 inches. Consider any named profiles, state, Fireteam, scenario and other restrictions independently. Cite the governing rules and do not substitute one declaration for the other.' : '',
    (!berserkJumpQuestion || /\b(?:fireteams?|links?|linked teams?|ft)\b/i.test(question)) ? 'For Berserk in a Fireteam, read the specific Fireteams and Berserk Sibylla clarification alongside the general Fireteam Order and CC restrictions. The clarification permits members possessing Berserk to declare and perform it; members without it Idle. Berserk includes Move + CC Attack, not a later separate CC declaration. The Fireteam leader-only CC Roll restriction specifically refers to several members engaged in the same CC. The nearby reminder says except Berserk, so acknowledge the conflicting wording rather than asserting an unqualified leader-only prohibition or calling the different-target interaction an explicit official answer. For named profiles, states, scenario exceptions or other compound questions, check all applicable requirements and identify unresolved points; do not silently extend a general interpretation.' : '',
    'For ammunition calculations, distinguish hits, Saving Rolls per hit, additional Critical saves, and Wounds per failed save. T2 is one save per hit, inflicting 2 Wounds on failure; its extra Critical save inflicts only 1 Wound on failure. A single T2 Critical therefore requires two saves, not three. Failing both causes 3 Wounds (2 + 1). Identify the dice before rolling. Do not substitute Double Action mechanics or silently change the number of failures in the question. Questions asking how many Wounds are EXPLANATORY and should begin with the numerical result, not Yes.',
    cautiousQuestion && hiddenQuestion ? 'Cautious Movement has a specific REMEMBER: a Trooper still in Hidden Deployment is neither a Model nor a Marker. Its LoF or ZoC from the recorded position cannot by itself generate an ARO to an otherwise ARO-free Cautious Movement, so it cannot reveal to create that ARO. Check other enemies, endpoint LoF/ZoC, the Hackable Model Hacking Area rule, applicable Stealth and user eligibility separately rather than assuming every movement has no ARO. Do not extend the REMEMBER to every source of ARO eligibility. The general Hidden Deployment rule about checking its recorded position presupposes an available ARO; revealing on a legal ARO does not create one retroactively. The active hidden Trooper declaring its own Cautious Movement, or revealing to prevent an opponent returning to a Marker State in LoF, are different rules; explain the relevant cases and cite the respective evidence. If a material fact changes the result, explicitly distinguish those branches.' : '',
    'For Cautious Movement near an opposing Impersonation marker, apply the recommended table ruling: the marker counts as enemy for the endpoint check despite its allied targeting protection. Without Stealth, starting or ending inside its ZoC prevents ARO suppression; its choice not to react does not protect the mover from other eligible AROs. With applicable Stealth and outside the marker’s LoF, Cautious Movement can suppress AROs inside its ZoC/Hacking Area if all other conditions pass. Check Sixth Sense, Combat Instinct, other enemies, and user eligibility. Distinguish permission to declare the Skill from suppressing AROs. State that the Impersonation interaction is a recommended table ruling, not an explicit official clarification; label it EVIDENCE-BOUNDED INTERPRETATION. Cite Cautious Movement, Impersonation, Stealth, and Alignment when supported by the selected evidence. Never justify an unconditional yes merely because the marker remains unrevealed, or assume an Attack ARO exists when Cautious Movement suppresses it. Questions where the mover is impersonating are a separate interaction.',
    'Deployable Cover grants Partial Cover or a specified variant; Vitroferro replaces its ordinary +3 Saving Roll MOD with +6. Check No Cover before granting that benefit: a Trooper with No Cover cannot receive Partial Cover MODs, including Vitroferro. Nanoscreen has separate BS and Saving Roll MODs and does not itself grant permission to claim Partial Cover. Do not assume Nanoscreen overrides No Cover, or grant +9 without checking the actual profile and restrictions. Keep hypothetical profiles without No Cover and explicit scenario exceptions on the evidence path.',
    'Engineer cancels only states whose own cancellation rules permit Engineer, not every state affecting a STR Trooper. Read the named state’s cancellation conditions before granting a repair. Possessed is not canceled by Engineer or a GizmoKit: its ordinary cancellation methods are 1 Command Token during the owning player’s Tactical Phase Executive Use step, or the owning player’s Total Control causing a failed Saving Roll on the Possessed TAG. Total Control is the program; Possessed is the state. Do not confuse Possessed with Isolated or Immobilized.',
    'Check each declared Skill’s labels and apply every restriction that targets those labels. Permission to declare a Skill combination does not waive its movement restrictions. In particular, Dodge has the Movement label: during an Impetuous activation its movement must obey Impetuous priorities, including the enemy Deployment Zone exception. Do not extend Impetuous Phase restrictions to an ordinary Order or a reactive Dodge merely because the Trooper has Impetuous.',
    'Read each state restriction according to its operative verb. Declaration limits apply in both Turns unless explicitly limited. They restrict declarations only. Separately enforce explicit loss, cancellation or suppression of skills and equipment. IMM-A allows only Dodge (PH -6), including in the Active Turn; IMM-B allows only Reset (WIP -3). When both states apply simultaneously, intersect the allowed declarations: neither Dodge nor Reset is permitted. Do not reinterpret A and B together as separate alternatives.',
    'Impact templates: determine ALL attacker MODs from the Main Target, then compare the same attack Roll independently against every Secondary Target. A secondary target’s Dodge (-6) does not modify the attacker’s Success Value. Template Criticals count only against the Main Target; secondary targets face an ordinary success. MODs change the Attribute/Success Value, never the number rolled on the die: never turn a rolled 6 into 0 by subtracting 6. A template target without LoF Dodges at PH-3. In the reported Noctifer/Pandora example, the Noctifer crits model A on 6 and Pandora is secondary around the corner: Pandora’s PH12 becomes 9, her 14 fails, and the successful 6 hits her normally. She takes the weapon’s normal saves, with no additional Critical save. Check actual profile facts and other conditions in different cases. The blast must reach her from the Blast Focus; if scenery blocks that path, she is unaffected. Cite Impact Template Weapons, Template Weapons and Equipment, Dodge, and Rolls together rather than citing Dodge alone.',
    'Distinguish Dodge (-3), the profile Skill imposing a penalty on opponents when its user Dodges, from the -3 PH penalty for Dodging a Template without LoF. Speculative Attack excludes the former negative MOD on its attack roll, but does not remove the latter penalty on the defender’s Dodge.',
    'White Noise blocks LoF for all MSV levels and Marksmanship; ordinary Smoke and White Noise are different. Discover is not a BS Attack. The exception for a Trooper targeted by a BS Attack through a Zero Visibility or White Noise Zone does not activate merely because someone declares Discover. MSV1 cannot initiate a LoF-requiring shot through White Noise. Return fire requires being targeted by a BS Attack through the zone and only grants LoF to that attacker; the visor cannot reduce the resulting -6. This is normally Reactive Turn but can also allow the second Short Skill in Active Turn after receiving a BS Attack ARO. Do not call it Reactive-only. Apply the target’s Albedo MOD separately, together with other applicable MODs and the normal total MOD cap; if the targeted trooper has Sixth Sense, it cancels the resulting -6 visibility MOD, but never the separate Albedo MOD. Against Albedo (-3), that means -3 from these two effects, plus Range, Cover and other applicable MODs.',
    'For Transmutation or any replacement that cannot fit, apply Replacing Game Elements as well as the named Skill. First check legal replacement positions. For a mandatory and inevitable replacement, insufficient Silhouette volume causes IMM-A that can only end when the containing space changes; Dodge and Engineer cannot cancel it. Do not conflate missing an alternative miniature (use a Token) with insufficient physical space. Distinguish mandatory replacement from an optional profile change rather than assuming all Transmutation types are mandatory.',
    'Distinguish declaring the Reload Short Skill/ARO (Attack label) from automatic Baggage replenishment during the States Phase. The latter does not declare a Skill or Attack, so the prohibition on declaring Skills in that phase does not prevent it. Camouflaged does not disable Automatic Equipment and the automatic replenishment does not reveal the marker. Declaring Reload is a separate Attack declaration that reveals a Camouflaged Trooper. Check allied Zone of Control, the Baggage provider’s non-Null status, and Non-Reloadable restrictions; do not generalize this permission to Null or other materially different states.',
    'NFB suppression lasts until the overriding effect is canceled or voluntarily deactivated. Cybermask suppresses Mimetism while IMP-2 applies. For Discover + BS Attack against Cybermask IMP-2, do not apply Mimetism to Discover; a successful Discover cancels IMP-2 and Cybermask, so Mimetism applies to the subsequent shot in that Order. Apply Impersonation cancellation timing across the whole Order; do not invent a next-Order delay. IMP-1 is a different case.',
    'Before answering, silently translate informal player wording into the practical rules question. For example, "breaks Stealth" means the declaration causes the Trooper to lose Stealth protection and permits an otherwise-suppressed ARO; it does not mean permanently removing the Skill.',
    'A player may voluntarily cancel a whole Fireteam in either the Active or Reactive Turn at no Order or Command Token cost, but must announce it before either player spends the Order. Do not omit this explicit permission when listing automatic cancellation causes. Do not treat cancelling the whole Fireteam as permission for a single member to leave voluntarily or for cancellation after an Order has been spent.',
    'Scope the ruling to the precise trigger the player asks about. Counterfactual wording ("was going to", "would have", "intended", "originally") describes a proposed event. Answer whether THAT proposal alone grants the requested result, even when a different event could independently grant it. Keep the same actor, target, time and location in questionMeaning, practicalResult and the first sentence. Do not substitute the eventual target or location for the proposed one.',
    'Check the earliest legal trigger against the actual sequence. If failure changes a position or state BEFORE eligibility is checked, evaluate the proposed position or state alone first. If eligibility was already established, apply the rules on persistence or cancellation. Cite the relevant transition and explain what actually happens. A possible independent trigger is a caveat AFTER the direct answer, never a reason to reverse it or list a material ambiguity. If the question explicitly asks about the final position or actual effect, evaluate that instead.',
    'Do not silently assume an omitted game state, Turn, active/reactive role, target, declared Skill, range, equipment, or other fact when changing that fact could change the answer. A fact is material only if it changes the result for the SAME trigger. Identify every such ambiguity and evaluate all of its alternatives.',
    'If any material ambiguity has alternatives with different outcomes, conclusion must be DEPENDS, requestedOutcomeApplies must be null, and answer must begin "It depends." Explain each outcome concisely.',
    'Specific interpretation example: "Does Dodge break Stealth?" is ambiguous unless the acting Trooper and Turn are clear. An Active Trooper declaring Dodge does not meet Stealth’s protected-declaration requirements and can permit an otherwise-suppressed ARO; a Reactive Trooper’s Dodge does not use Stealth because Stealth functions during its user’s Active Turn. The unqualified question therefore requires DEPENDS and both cases.',
    'Silently identify every requirement, test whether it is satisfied, determine the practical game result, and then verify that the YES/NO wording agrees with that result. Never state correct premises and then reverse their consequence.',
    'Return JSON only with exactly these fields: questionMeaning (string), questionType (BINARY or EXPLANATORY), materialAmbiguities (array of objects containing missingFact and alternatives, where alternatives is an array of at least two objects containing state and outcome), assumptions (always an empty array), requirementChecks (array of objects containing requirement, satisfied (true, false, or null), explanation, and citationIds), practicalResult (string), requestedOutcomeApplies (boolean or null), answer (string), conclusion (YES, NO, DEPENDS, UNRESOLVED, or INTERPRETATION), certainty (EXPLICIT RULES ANSWER or EVIDENCE-BOUNDED INTERPRETATION), and citationIds (array of corpus entry IDs).',
    'For a BINARY question, requestedOutcomeApplies must be true or false, conclusion must be YES when true and NO when false, and answer must begin with the same Yes or No. For an EXPLANATORY question, requestedOutcomeApplies must be null.',
    'Use EXPLICIT RULES ANSWER when the corpus directly states the answer, even if supporting context spans several entries. Use EVIDENCE-BOUNDED INTERPRETATION when the exact result must be inferred. Use UNRESOLVED when the corpus cannot answer.',
    'Always provide at least one requirement check. Cite the exact supplied IDs in citationIds. For ambiguity use EXPLANATORY, DEPENDS, null, and start with It depends. Never invent citations.',
    'Check official worked examples first. When facts, timing and conditions match, apply and cite the specific example ahead of any inference from a general rule. Explain the decisive condition. Never extend a partial match to different facts. Respect controlling errata, FAQ and explicit exceptions. Flag unresolved conflicts instead of guessing.',
    'For every question, isolate the precise permission or outcome asked about, including informal phrasing. If it has one supported answer, use BINARY and start with Yes. or No. followed immediately by the applicable action, actor and timing. A choice among other legal actions, different capabilities of participants, or an exception at a later step does not justify DEPENDS when the requested action has the same answer. Test each alternative against that exact action at that exact step. If the verdict is unchanged, clear materialAmbiguities. Use DEPENDS only if a missing fact reverses that verdict, and state exactly when yes and when no. For open questions give the direct result first. Never force a verdict from insufficient evidence.',
    'In the visible answer itself, explain the practical consequences of every relevant choice for each affected participant. For ordered actions say what each choice consumes, what remains possible or prohibited at the next step, and when. For effects state the resulting rolls, state changes or restrictions as relevant. Cover both success and failure when they matter. Include only consequences supported by cited evidence. Put the verdict and consequences in the first 650 characters, before background. Copy the consequence sentence(s) from answer into practicalResult.',
    'Final check: answer the exact proposed scenario first. If your Yes requires replacing what was going to happen with something that actually happens later, correct the scope and conclusion. If essential facts for that same scenario really are missing, use DEPENDS with alternatives. Keep the conclusion, answer opening, and requestedOutcomeApplies consistent.',
    'For each weapon identify the exact mode and read its entire chart row. Apply all of its traits, labels, ammunition and skill requirements together. Never transfer traits between modes or weapons. Separate gaining an ARO from using it legally, and distinguish sight to the active trooper from sight to a chosen target or point. A waiver applies only to its own requirement. Check active versus reactive restrictions and explicit exceptions before deciding. Cite the profile and decisive rules. If modes differ explain each relevant outcome.',
    'Cite only entry IDs that directly support the answer. Never mention entry IDs in the prose answer.',
    'Check each named subtype, mode, level or role before applying a parent prohibition. In requirementChecks cite the applicable variant condition and test it against the initial state. Distinguish initial deployment from subsequent activation or redeployment. Never use the resulting state to invalidate the initial action. Distinguish declaration from execution. After each change recheck triggered membership, cancellation, eligibility and other effects for the affected individual AND group until stable. Report the final outcome first with its timing and cite each decisive link. Do not import conditions from sibling variants or assume an unrelated trigger.',
    ...entries.filter(e=>corpus.chunks[Number(e.id.slice(1))-1].interactionClause).map(e=>'Check scope and timing: '+e.id+' '+e.section+' — '+e.text),
    JSON.stringify({ sources, entries }),
  ].filter(Boolean).join('\n')
  return { text, evidenceIds: new Set(entries.map((entry) => entry.id)), entryCount: entries.length, characterCount: characters, terminology, modelResolution, modelSearchTerms }
}

export function createDeepSeekRulesAnswer({ fetchImpl = fetch, usagePath = process.env.DEEPSEEK_USAGE_PATH || DEFAULT_USAGE_PATH, now = () => Date.now(), logger = console, requestTimeoutMs = REQUEST_TIMEOUT_MS } = {}) {
  return async function answerRulesQuestion({ question, corpus, modelResolution = null }) {
    const cleanQuestion = String(question || '').trim()
    if (!cleanQuestion) throw new Error('A rules question is required.')
    if (cleanQuestion.length > 1000) throw new Error('Rules question exceeds 1000 characters.')
    corpus = interactionCorpus(corpus,cleanQuestion)
    const key = String(process.env.DEEPSEEK_API_KEY || '')
    const model = DEEPSEEK_RULES_MODEL
    const versions = buildVersions(corpus)
    const modelContext = publicRulesModelResolution(modelResolution)
    const fail = (limitation) => ({ ...unavailable(cleanQuestion, versions, limitation), modelContext })
    if (!key) return fail('DeepSeek is not configured.')

    let evidence
    try { evidence = buildRulesEvidencePrompt(corpus, cleanQuestion, { modelResolution }) } catch { return fail('No relevant official rules evidence was found.') }
    const corpusPrompt = evidence.text
    const usage = await readUsage(usagePath, logger)
    const timestamp = now()
    const limits = { hourly: Number(process.env.DEEPSEEK_HOURLY_LIMIT_USD || 1), monthly: Number(process.env.DEEPSEEK_MONTHLY_LIMIT_USD || 10) }
    const hourly = usage.records.filter((item) => timestamp - item.timestamp < 60 * 60 * 1000).reduce((sum, item) => sum + item.cost, 0)
    const monthKey = calendarMonth(timestamp)
    const monthly = usage.records.filter((item) => calendarMonth(item.timestamp) === monthKey).reduce((sum, item) => sum + item.cost, 0)
    const estimatedInputTokens = Math.ceil((corpusPrompt.length + cleanQuestion.length) * ESTIMATED_TOKENS_PER_CHARACTER)
    // Cache hits are best-effort, so admission control assumes a peak-rate cache miss.
    const preflightCost = estimatedInputTokens / 1e6 * V4_PRO_PRICING.peak.cacheMissInput + MAX_OUTPUT_TOKENS / 1e6 * V4_PRO_PRICING.peak.output
    if (hourly + preflightCost > limits.hourly || monthly + preflightCost > limits.monthly) return fail('DeepSeek spending limit reached.')

    try {
      const response = await fetchWithHardTimeout(fetchImpl, 'https://api.deepseek.com/chat/completions', {
        method: 'POST',
        headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          model,
          temperature: 0,
          max_tokens: MAX_OUTPUT_TOKENS,
          response_format: { type: 'json_object' },
          thinking: { type: 'enabled' },
          reasoning_effort: 'high',
          messages: [{ role: 'system', content: corpusPrompt }, { role: 'user', content: cleanQuestion }],
        }),
      }, requestTimeoutMs)
      const responseText = await response.text()
      if (!response.ok) return fail(`DeepSeek was unavailable (HTTP ${response.status}).`)
      if (!String(response.headers?.get?.('content-type') || '').toLowerCase().includes('application/json') || !responseText.trim()) return fail('DeepSeek returned an unusable response.')
      let payload
      try { payload = JSON.parse(responseText) } catch { return fail('DeepSeek returned an unusable response.') }
      let activeEvidence = evidence
      let choice = payload?.choices?.[0]
      let finishReason = String(choice?.finish_reason || 'missing')
      // A long reasoning trace must not turn a rules answer into a blank Discord
      // response. Retry once with only the top clauses and reasoning disabled.
      if (finishReason === 'length') {
        activeEvidence = buildRulesEvidencePrompt(corpus, cleanQuestion, { limit: 6, maxEvidenceCharacters: 12000, modelResolution })
        const retry = await fetchWithHardTimeout(fetchImpl, 'https://api.deepseek.com/chat/completions', {
          method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
          body: JSON.stringify({ model, temperature: 0, max_tokens: 1200, response_format: { type: 'json_object' }, thinking: { type: 'disabled' }, reasoning_effort: 'low', messages: [{ role: 'system', content: activeEvidence.text }, { role: 'user', content: cleanQuestion }] }),
        }, requestTimeoutMs)
        const retryText = await retry.text()
        if (!retry.ok || !String(retry.headers?.get?.('content-type') || '').toLowerCase().includes('application/json') || !retryText.trim()) return fail('DeepSeek was unavailable.')
        try { payload = JSON.parse(retryText) } catch { return fail('DeepSeek returned an unusable response.') }
        choice = payload?.choices?.[0]
        finishReason = String(choice?.finish_reason || 'missing')
      }
      const charge = await recordProviderUsage({ payload, usage, usagePath, now: timestamp, model })
      logger.info?.(`DeepSeek rules provider completion: finish_reason=${finishReason} content_length=${String(choice?.message?.content || '').length} reasoning_content_present=${Boolean(choice?.message?.reasoning_content)}`)
      if (finishReason === 'length') return fail('DeepSeek could not complete the answer after a compact retry.')
      if (choice?.message?.tool_calls?.length) return fail('DeepSeek returned an unsupported tool request.')
      let parsed
      try { parsed = JSON.parse(choice?.message?.content) } catch { return fail('DeepSeek returned an unusable answer.') }
      const checked = validateDirectAnswer(parsed, corpus, activeEvidence.evidenceIds)
      const answer = checked.ok ? parsed : recoverGroundedAnswer(parsed, activeEvidence.evidenceIds)
      if (!answer) {
        logger.warn?.(`DeepSeek rules output rejected mechanically: ${checked.reason}`)
        return fail('DeepSeek returned an unusable answer.')
      }
      if (!checked.ok) logger.warn?.(`DeepSeek rules output recovered from partial schema: ${checked.reason}`)
      logger.info?.(`DeepSeek rules request: evidence_entries=${activeEvidence.entryCount} evidence_characters=${activeEvidence.characterCount} prompt_tokens=${charge.promptTokens} cache_hit_tokens=${charge.cacheHitTokens} cache_miss_tokens=${charge.cacheMissTokens} completion_tokens=${charge.completionTokens} rate_period=${charge.ratePeriod} cost_usd=${charge.cost.toFixed(6)} outcome=answered`)
      return {
        question: cleanQuestion,
        versions,
        status: 'DEEPSEEK RULES ANSWER', spanish: corpus.deskLanguage==='es',
        terminology: publicTerminology(activeEvidence.terminology),
        modelContext,
        deepSeek: {
          answer: answer.answer.trim(),
          conclusion: answer.conclusion,
          certainty: answer.certainty,
          interpretationRequired: answer.certainty === 'EVIDENCE-BOUNDED INTERPRETATION',
          sources: mapCitations(answer.citationIds, corpus),
        },
      }
    } catch (error) {
      logger.warn?.(`DeepSeek rules provider error: ${error instanceof Error ? error.message : 'request failed'}`)
      if (error?.code === 'DEEPSEEK_TIMEOUT') return fail('DeepSeek timed out after 60 seconds. Please try again later.')
      return fail('DeepSeek was unavailable.')
    }
  }
}

function publicTerminology(resolution) {
  if (!resolution) return undefined
  return {
    intent: resolution.intent,
    conceptSignature: resolution.conceptSignature,
    concepts: resolution.entities.map((item) => item.canonicalName),
    correctionsApplied: resolution.correctedQuestion !== resolution.normalized,
  }
}

async function fetchWithHardTimeout(fetchImpl, url, options, timeoutMs) {
  const controller = new AbortController()
  let timer
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      controller.abort()
      const error = new Error('request exceeded its hard deadline')
      error.code = 'DEEPSEEK_TIMEOUT'
      reject(error)
    }, Math.max(1, Number(timeoutMs) || REQUEST_TIMEOUT_MS))
  })
  try {
    return await Promise.race([fetchImpl(url, { ...options, signal: controller.signal }), timeout])
  } finally {
    clearTimeout(timer)
  }
}

export const createDeepSeekFallback = createDeepSeekRulesAnswer

export function validateDirectAnswer(parsed, corpus, permittedEvidenceIds = null) {
  if (typeof parsed?.questionMeaning !== 'string' || !parsed.questionMeaning.trim()) return { ok: false, reason: 'missing interpreted question meaning' }
  if (!['BINARY', 'EXPLANATORY'].includes(parsed?.questionType)) return { ok: false, reason: 'invalid question type' }
  if (!Array.isArray(parsed?.requirementChecks) || parsed.requirementChecks.length === 0) return { ok: false, reason: 'missing requirement checks' }
  if (!Array.isArray(parsed?.materialAmbiguities)) return { ok: false, reason: 'missing ambiguity analysis' }
  if (!Array.isArray(parsed?.assumptions) || parsed.assumptions.length !== 0) return { ok: false, reason: 'answer made an unsupported assumption' }
  if (typeof parsed?.practicalResult !== 'string' || !parsed.practicalResult.trim()) return { ok: false, reason: 'missing practical result' }
  if (!parsed || typeof parsed.answer !== 'string' || !parsed.answer.trim()) return { ok: false, reason: 'missing answer' }
  if (!['YES', 'NO', 'DEPENDS', 'UNRESOLVED', 'INTERPRETATION'].includes(parsed.conclusion)) return { ok: false, reason: 'invalid conclusion' }
  if (!['EXPLICIT RULES ANSWER', 'EVIDENCE-BOUNDED INTERPRETATION'].includes(parsed.certainty)) return { ok: false, reason: 'invalid certainty' }
  if (!Array.isArray(parsed.citationIds)) return { ok: false, reason: 'missing citationIds' }
  if (parsed.conclusion !== 'UNRESOLVED' && parsed.citationIds.length === 0) return { ok: false, reason: 'missing citations' }
  const maximum = corpus?.chunks?.length || 0
  const validCitation = (id) => /^C\d{4}$/.test(id) && Number(id.slice(1)) >= 1 && Number(id.slice(1)) <= maximum && (!permittedEvidenceIds || permittedEvidenceIds.has(id))
  if (parsed.citationIds.some((id) => !validCitation(id))) return { ok: false, reason: 'invalid citation ID' }
  if (parsed.requirementChecks.some((check) => !check || typeof check.requirement !== 'string' || !check.requirement.trim() || ![true, false, null].includes(check.satisfied) || typeof check.explanation !== 'string' || !check.explanation.trim() || !Array.isArray(check.citationIds) || check.citationIds.some((id) => !validCitation(id)))) return { ok: false, reason: 'invalid requirement check' }
  if (parsed.materialAmbiguities.some((ambiguity) => !ambiguity || typeof ambiguity.missingFact !== 'string' || !ambiguity.missingFact.trim() || !Array.isArray(ambiguity.alternatives) || ambiguity.alternatives.length < 2 || ambiguity.alternatives.some((alternative) => !alternative || typeof alternative.state !== 'string' || !alternative.state.trim() || typeof alternative.outcome !== 'string' || !alternative.outcome.trim()))) return { ok: false, reason: 'invalid ambiguity analysis' }
  if (parsed.materialAmbiguities.length > 0) {
    if (parsed.conclusion !== 'DEPENDS' || parsed.requestedOutcomeApplies !== null) return { ok: false, reason: 'ambiguous question must conclude DEPENDS' }
    if (!/^it depends\b/i.test(parsed.answer.trim())) return { ok: false, reason: 'ambiguous answer must explain that it depends' }
  }
  if (!parsed.materialAmbiguities.length && parsed.conclusion === 'DEPENDS') return {ok:false,reason:'missing ambiguity alternatives'}
  if (/^(YES|NO)$/.test(parsed.conclusion) && parsed.questionType !== 'BINARY')
    return {ok:false,reason:'binary answer requires a matching question type'}
  if (parsed.questionType === 'BINARY') {
    if (parsed.materialAmbiguities.length > 0) return { ok: true }
    if (typeof parsed.requestedOutcomeApplies !== 'boolean') return { ok: false, reason: 'binary answer is missing its outcome' }
    const expected = parsed.requestedOutcomeApplies ? 'YES' : 'NO'
    if (parsed.conclusion !== expected) return { ok: false, reason: 'conclusion contradicts requested outcome' }
    if (!new RegExp(`^${expected}\\b`, 'i').test(parsed.answer.trim())) return { ok: false, reason: 'answer prose contradicts conclusion' }
  } else if (parsed.requestedOutcomeApplies !== null) return { ok: false, reason: 'explanatory answer must use a null requested outcome' }
  return { ok: true }
}

// Providers occasionally omit a bookkeeping field even when they have supplied a
// direct, evidence-grounded answer.  Do not turn that into a blank bot response.
// We retain only answer text, normalize the display fields, and attach the selected
// official evidence when the provider omitted valid citation IDs.
function recoverGroundedAnswer(parsed, evidenceIds) {
  const answer = String(parsed?.answer || '').trim()
  if (!answer) return null
  const conclusion = ['YES', 'NO', 'DEPENDS', 'UNRESOLVED', 'INTERPRETATION'].includes(String(parsed?.conclusion || '').toUpperCase())
    ? String(parsed.conclusion).toUpperCase()
    : /^yes\b/i.test(answer) ? 'YES' : /^no\b/i.test(answer) ? 'NO' : 'INTERPRETATION'
  const certainty = ['EXPLICIT RULES ANSWER', 'EVIDENCE-BOUNDED INTERPRETATION'].includes(parsed?.certainty)
    ? parsed.certainty
    : 'EVIDENCE-BOUNDED INTERPRETATION'
  const permitted = new Set(evidenceIds || [])
  const citationIds = Array.isArray(parsed?.citationIds)
    ? parsed.citationIds.filter((id) => permitted.has(id))
    : []
  return { answer, conclusion, certainty, citationIds: citationIds.length ? citationIds : [...permitted].slice(0, 3) }
}

function mapCitations(ids, corpus) {
  return [...new Set(ids)].map((id) => {
    const chunk = corpus.chunks[Number(id.slice(1)) - 1]
    const source = corpus.manifest.sources.find((item) => item.id === chunk.sourceId)
    return { id, title: source?.title || chunk.title, version: source?.version || chunk.version, page: chunk.exampleUrl ? 'Wiki' : chunk.printedPage || `PDF ${chunk.pdfPage}`, section: chunk.section, url: chunk.exampleUrl || source?.officialUrl || chunk.sourceUrl }
  })
}
function buildVersions(corpus) { return (corpus?.manifest?.sources || []).map((source) => ({ id: source.id, version: source.version, label: source.id === 'its-season-18' ? 'ITS Season 18' : `${source.title} ${source.version}` })) }
function unavailable(question, versions, limitation) { return { question, versions, status: 'AI RULES ANSWER UNAVAILABLE', limitation } }
function calendarMonth(timestamp) { const date = new Date(Number(timestamp)); return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}` }
export function calculateDeepSeekV4ProCost(apiUsage, timestamp) {
  const promptTokens = Math.max(0, Number(apiUsage?.prompt_tokens || 0))
  const completionTokens = Math.max(0, Number(apiUsage?.completion_tokens || 0))
  const reportedHit = Math.max(0, Number(apiUsage?.prompt_cache_hit_tokens || 0))
  const reportedMiss = Math.max(0, Number(apiUsage?.prompt_cache_miss_tokens || 0))
  const hasCacheBreakdown = Number.isFinite(Number(apiUsage?.prompt_cache_hit_tokens)) && Number.isFinite(Number(apiUsage?.prompt_cache_miss_tokens))
  const cacheHitTokens = hasCacheBreakdown ? Math.min(promptTokens, reportedHit) : 0
  const cacheMissTokens = hasCacheBreakdown ? Math.max(0, Math.min(promptTokens, reportedMiss) + Math.max(0, promptTokens - reportedHit - reportedMiss)) : promptTokens
  const peak = isDeepSeekPeakPeriod(timestamp)
  const rates = peak ? V4_PRO_PRICING.peak : V4_PRO_PRICING.offPeak
  const cost = cacheHitTokens / 1e6 * rates.cacheHitInput + cacheMissTokens / 1e6 * rates.cacheMissInput + completionTokens / 1e6 * rates.output
  return { promptTokens, completionTokens, cacheHitTokens, cacheMissTokens, ratePeriod: peak ? 'peak' : 'off-peak', cost }
}

export function isDeepSeekPeakPeriod(timestamp) {
  const date = new Date(Number(timestamp))
  const day = date.getUTCDay()
  const hour = date.getUTCHours()
  return day >= 1 && day <= 5 && ((hour >= 1 && hour < 4) || (hour >= 6 && hour < 10))
}

async function recordProviderUsage({ payload, usage, usagePath, now, model }) {
  const charge = calculateDeepSeekV4ProCost(payload?.usage, now)
  if (payload?.usage) {
    usage.records.push({ timestamp: now, cost: charge.cost, promptTokens: charge.promptTokens, completionTokens: charge.completionTokens, cacheHitTokens: charge.cacheHitTokens, cacheMissTokens: charge.cacheMissTokens, ratePeriod: charge.ratePeriod, model, outcome: 'provider-response' })
    await writeUsage(usagePath, usage)
  }
  return charge
}

export async function readUsage(path, logger = console) {
  try {
    const raw = await readFile(path, 'utf8')
    if (!raw.trim()) return { records: [] }
    const parsed = JSON.parse(raw)
    if (!parsed || !Array.isArray(parsed.records) || parsed.records.some((item) => !item || !Number.isFinite(Number(item.timestamp)) || !Number.isFinite(Number(item.cost)))) throw new Error('invalid usage ledger schema')
    return { records: parsed.records }
  } catch (error) {
    if (error?.code !== 'ENOENT') logger.warn?.(`DeepSeek rules usage ledger error: ${error instanceof Error ? error.message : 'unreadable ledger'}; starting with zero usage`)
    return { records: [] }
  }
}
export async function writeUsage(path, usage) { await mkdir(dirname(path), { recursive: true }); const temp = `${path}.${process.pid}.tmp`; await writeFile(temp, `${JSON.stringify({ records: usage.records })}\n`, 'utf8'); await rename(temp, path) }

// Share the evidence builder and strict citation checks with the original provider.
// Serialize paid calls so concurrent questions cannot overspend a shared ledger.
let paymentQueue = Promise.resolve()
export function openAIRules(request, fetchImpl = fetch) {
  const task = paymentQueue.then(() => openAICompletion(request, fetchImpl))
  paymentQueue = task.catch(() => {})
  return task
}

async function openAICompletion({question, corpus, modelResolution}, fetchImpl, correction = "") {
  corpus = interactionCorpus(corpus,question)
  const versions = buildVersions(corpus)
  const fail = reason => unavailable(question, versions, reason)
  const key = process.env.OPENAI_API_KEY?.trim()
  if (!key) return fail('OpenAI is not configured. Local rulings are still available.')
  const model = OPENAI_RULES_MODEL
  const path = resolve(process.env.BOT_FEEDBACK_PATH || '/data/bot-feedback','rules-v1','openai-usage.json')
  let evidence
  try { evidence = buildRulesEvidencePrompt(corpus,question,{modelResolution}) }
  catch { return fail('No relevant official rules evidence was found.') }
  try {
    const now=Date.now()
    const usage=await readUsage(path,{warn(){throw Error('ledger')}})
    const records=usage.records.filter(r=>now-r.timestamp<32*86400000)
    const cost=(input,output)=>(input*0.75+output*4.50)/1e6
    // Bring the actual retrieved example back into focus after the long context.
    const groupExample = groupPermission(question) && /\bjump(?:s|ing)?\b/i.test(question)
      ? corpus.chunks.find((c,i) => c.requiresGroupJump && evidence.evidenceIds.has('C'+String(i+1).padStart(4,'0')))
      : null
    const exampleCheck = groupExample ? '\nCheck the following selected evidence separately for each participant. '+groupExample.text+
      '\nKeep the non-users separate from users. Explain the non-users first. Explicitly state second Skill eligibility for Idle in a separate sentence, then for a Long Skill Jump. Do not infer a lost second Skill from a lack of movement.' : ''
    const outcomeCheck='\nFor an open question about what happens next, use questionType EXPLANATORY, requestedOutcomeApplies null, conclusion INTERPRETATION and empty materialAmbiguities when the sequence is settled. Certainty can still be EXPLICIT RULES ANSWER. State the final effect and when it occurs first. Preserve facts entailed by possessives and actions: a leader using its own item is the user, and putting its own off-table unit into play establishes who controls that unit and its prior absence. Do not invent alternate owners, failed actions, or interruptions. If an unstated event could interrupt the normal sequence, give the normal result with its trigger, not DEPENDS. Reserve DEPENDS for genuinely distinct outcomes of the stated situation. Recheck named subtype exceptions before broad restrictions. Follow any change to the group through cancellation and subsequent activation.'
    const instruction=evidence.text+exampleCheck+automaticScope(corpus.automaticContext,question)+"\n"+scenarioScope(question)+outcomeCheck+correction+'\nReturn JSON only.'
    const userQuestion=clarifyAutomatic(corpus.automaticContext,question,scopedQuestion(question))
    const reserve=cost(Buffer.byteLength(instruction+userQuestion)+256,MAX_OUTPUT_TOKENS)
    const spend=filter=>records.filter(filter).reduce((total,r)=>total+Number(r.cost),0)
    const hourly=Number(process.env.OPENAI_HOURLY_LIMIT_USD||process.env.DEEPSEEK_HOURLY_LIMIT_USD||1)
    const monthly=Number(process.env.OPENAI_MONTHLY_LIMIT_USD||process.env.DEEPSEEK_MONTHLY_LIMIT_USD||10)
    if (!(spend(r=>now-r.timestamp<3600000)+reserve<=hourly &&
          spend(r=>calendarMonth(r.timestamp)===calendarMonth(now))+reserve<=monthly))
      return fail('OpenAI spending limit reached.')
    const entry={timestamp:now,cost:reserve,model}
    records.push(entry)
    await writeUsage(path,{records})
    const response=await fetchImpl('https://api.openai.com/v1/chat/completions',{
      method:'POST',signal:AbortSignal.timeout(55000),
      headers:{authorization:'Bearer '+key,'content-type':'application/json'},
      body:JSON.stringify({model,store:false,reasoning_effort:'low',max_completion_tokens:MAX_OUTPUT_TOKENS,
        response_format:{type:'json_object'},messages:[{role:'system',content:instruction},{role:'user',content:userQuestion}]})
    })
    if (!response.ok) {
      if(response.status>=400&&response.status<500) {records.pop();await writeUsage(path,{records})}
      if(response.status===429){
        const payload=await response.json().catch(()=>null)
        const code=String(payload?.error?.code||'')
        const kind=String(payload?.error?.type||'')
        const reasons=new Map([
          ['credit_balance_exhausted','API credit balance exhausted'],
          ['insufficient_quota','API quota unavailable. Check billing and usage limits'],
          ['organization_spend_limit_exceeded','API organization spending limit reached'],
          ['api_key_spend_limit_exceeded','API key spending limit reached'],
          ['rate_limit_exceeded','API rate limit reached. Try again later'],
          ['tokens','Token rate limit reached. Try again later'],
          ['requests','Request rate limit reached. Try again later']
        ])
        const category=reasons.has(code)?code:reasons.has(kind)?kind:'unknown'
        console.warn(JSON.stringify({event:'llh_openai_limit',category,status:429}))
        return fail('OpenAI (HTTP 429). '+(reasons.get(category)||'Limit type unavailable.'))
      }
      return fail('OpenAI was unavailable (HTTP '+response.status+').')
    }
    const payload=await response.json()
    const {prompt_tokens,completion_tokens}=payload.usage||{}
    if(Number.isFinite(prompt_tokens)&&Number.isFinite(completion_tokens)){
      entry.cost=cost(prompt_tokens,completion_tokens)
      await writeUsage(path,{records})
    }
    const choice=payload.choices?.[0]
    if(choice?.finish_reason!=='stop'||choice.message?.refusal)return fail('OpenAI did not complete the ruling.')
    // Only fixed validator labels enter logs. Never log user text or provider content.
    const reject = reason => {
      console.warn(JSON.stringify({event:'llh_rules_validation',reason}))
      const note = reason==='unresolved' ? 'The selected rules did not resolve this question.'
        : reason.includes('citation') ? 'The answer lacked valid citations to the selected rules.'
        : 'The returned answer failed a consistency or formatting check.'
      return {...fail(note+' No ruling was saved.'),validationReason:reason}
    }
    let answer
    try { answer=JSON.parse(choice.message.content) } catch { return reject('invalid JSON') }
    if(missesAutomaticEffect(corpus.automaticContext,question,answer)){
      if(correction)return reject('missing automatic effect analysis')
      return openAICompletion({question,corpus,modelResolution},fetchImpl,
        '\nYour answer only addressed declaration. Independently resolve whether the effect can actually be used and state that explicitly. If disabled, identify the concrete unmet requirement or disabling effect apart from the declaration list.')
    }
    if(reactiveTargetlessUse(question) && (answer?.conclusion!=='NO' || !/targetless/i.test(answer?.answer||'') || !/^no\b/i.test(answer?.answer||''))){
      if(correction)return reject('contradiction with reactive trait requirement')
      return openAICompletion({question,corpus,modelResolution},fetchImpl,
        '\nRecheck the Reactive Turn requirement of Targetless against the stated lack of sight. Do not change the scenario or conflate the right to react with satisfying this trait. Name the controlling trait in the answer.')
    }
    if(answer?.conclusion==='UNRESOLVED'&&!correction&&/\b(?:doorways?|gates?|access width)\b/i.test(question)&&/access width/i.test(evidence.text))
      return openAICompletion({question,corpus,modelResolution},fetchImpl,'\nCheck Access Width and the named movement skill. When multiple widths have different results, give each outcome explicitly.')
    if(answer?.conclusion==='UNRESOLVED')return reject('unresolved')
    const idleConflict = groupExample && /\bidle\b[^.!?\n]{0,100}\b(?:cannot|can.t|does not|do not|no|loses?|forfeits?|without|not eligible for|may not)\s+(?:(?:get|take|declare|perform|use|have)\s+)?(?:(?:a|the|its|their)\s+)?(?:second|2nd)\s+skill/i.test(answer?.answer || '')
    if (idleConflict && correction) return reject('contradiction with cited example')
    if (!correction && groupPermission(question) &&
        (idleConflict || answer?.conclusion==='DEPENDS' || (/\bfirst\b/i.test(question) && /\bsecond skill\b/i.test(evidence.text) && !/\bsecond\b|2nd/i.test(answer?.answer || '')))) {
      return openAICompletion({question,corpus,modelResolution},fetchImpl,
        '\nCheck whether every member is granted the specified action by the trigger alone. A personal ability or a different action is separate. Give the binary ruling if supported. Explain the next step for EACH alternative in answer, explicitly including second Skill eligibility where relevant. Preserve genuine uncertainty.')
    }
    const validation=validateDirectAnswer(answer,corpus,evidence.evidenceIds)
    if(!validation.ok){
      // Re-enter inside the current queue slot, with a fresh budget check.
      // Only fixed validator labels are passed back, never generated prose.
      if(!correction && /ambiguous|contradict|unsupported assumption|binary answer|explanatory answer|missing ambiguity/.test(validation.reason)){
        return openAICompletion({question,corpus,modelResolution},fetchImpl,
          '\nRe-evaluate the original question from the supplied evidence. The previous response failed validation: '+validation.reason+
          '. Distinguish the requested trigger from an independent exception. If the same trigger still has multiple outcomes, use EXPLANATORY, DEPENDS, null and begin It depends. Otherwise give the direct ruling with no materialAmbiguities. Recheck all citations.')
      }
      return reject(validation.reason)
    }
    return {question,versions,status:'OPENAI RULES ANSWER',answerSource:'PENDING_OPENAI',
      spanish:corpus.deskLanguage==='es',modelContext:publicRulesModelResolution(modelResolution),
      deepSeek:{answer:answer.answer.trim(),conclusion:answer.conclusion,certainty:answer.certainty,
        interpretationRequired:answer.certainty==='EVIDENCE-BOUNDED INTERPRETATION',sources:mapCitations(answer.citationIds,corpus)}}
  } catch {return fail('OpenAI or its usage ledger was unavailable.')}
}
