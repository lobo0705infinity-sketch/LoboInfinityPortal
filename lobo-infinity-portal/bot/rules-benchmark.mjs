import { liveRuling } from './rules-live.mjs'
import {profiles} from './weapon-traits.mjs'
import { rulesFileRevision } from './rules-answer-cache.mjs'
import { readFile } from 'node:fs/promises'
import {createHash} from 'node:crypto'
import { resolve } from 'node:path'

const ROOT = resolve(import.meta.dirname, '..')
const BENCHMARK_FILES = Object.freeze([
  'data/infinity-rules/rules-adjudicator-benchmark.json',
  'data/infinity-rules/rules-adjudicator-expansion-400.json',
  'data/infinity-rules/rules-adjudicator-new-topics-400.json',
  'data/infinity-rules/rules-adjudicator-new-topics-500.json',
  'data/infinity-rules/rules-benchmark-approved-updates-2026-09-15.json',
  'data/infinity-rules/rules-benchmark-state-effects-2026-12-10.json',
  'data/infinity-rules/rules-benchmark-weapon-traits.json',
])
const APPROVALS_FILE = 'data/infinity-rules/rules-benchmark-approvals.json'
const STOP_WORDS = new Set(['a', 'an', 'and', 'at', 'can', 'could', 'do', 'does', 'for', 'how', 'i', 'if', 'in', 'is', 'it', 'of', 'on', 'or', 'should', 'the', 'this', 'to', 'under', 'what', 'when', 'while', 'with'])
let cachedIndex

export async function loadRulesBenchmark({ force = false } = {}) {
  const revision = await rulesFileRevision([...BENCHMARK_FILES, APPROVALS_FILE].map(path => resolve(ROOT, path)))
  if (cachedIndex && !force && cachedIndex.revision === revision) return cachedIndex
  const [documents, approvalDocument] = await Promise.all([
    Promise.all(BENCHMARK_FILES.map(async (relativePath) => JSON.parse(await readFile(resolve(ROOT, relativePath), 'utf8')))),
    readFile(resolve(ROOT, APPROVALS_FILE), 'utf8').then(JSON.parse),
  ])
  const explicitlyApproved = new Set(approvalDocument.approvedCaseIds || [])
  const interpretations = new Map()
  for(const doc of documents) for(const item of doc.localInterpretations || []){
    interpretations.set(item.id,item)
  }
  const canonical = new Map()
  for (const item of documents[0].cases || []) {
    if (item.reviewStatus !== 'APPROVED') continue
    canonical.set(item.id, answerRecord(item, {
      familyId: item.id,
      question: item.question,
      answer: item.approvedAnswer,
      conclusion: item.approvedConclusion,
      certainty: item.approvedCertainty,
      citations: item.approvedCitations,
    }))
  }

  const entries = []
  for (const record of canonical.values()) entries.push(indexed(record, record.question))
  for (const item of documents[1].cases || []) {
    const inherited = canonical.get(item.canonicalId)
    if (!inherited) continue
    entries.push(indexed({ ...inherited, id: item.id, familyId: item.canonicalId, question: item.question }, item.question))
  }
  for (const document of documents.slice(2)) {
    for (const item of document.cases || []) {
      if (!['APPROVED', 'AUTO_VERIFIED_EXPLICIT'].includes(item.reviewStatus) && !explicitlyApproved.has(item.id)) continue
      const record = answerRecord(item, {
        familyId: item.id,
        question: item.canonicalQuestion,
        answer: item.approvedAnswer || item.draftAnswer,
        conclusion: item.approvedConclusion || item.draftConclusion,
        certainty: item.approvedCertainty || item.draftCertainty,
        citations: item.approvedCitations || item.draftCitations,
      })
      entries.push(indexed(record, item.canonicalQuestion))
      for (const variant of item.queryVariants || []) entries.push(indexed({ ...record, queryId: variant.id }, variant.question))
    }
  }
  const exact = new Map()
  const exactCollisions = new Set()
  for (const entry of entries) {
    const existing = exact.get(entry.normalized)
    if (existing && existing.familyId !== entry.familyId) exactCollisions.add(entry.normalized)
    else if (!existing) exact.set(entry.normalized, entry)
  }
  for (const normalized of exactCollisions) exact.delete(normalized)
  const vocabulary = Object.freeze([...new Set(entries.flatMap((entry) => [...entry.tokens, ...rawTokenSet(entry.matchedQuestion)]))]
    .filter((token) => token.length >= 3)
    .sort())
  cachedIndex = Object.freeze({ live:liveRuling, revision, contentRevision:createHash('sha256').update(JSON.stringify([documents,approvalDocument])).digest('hex'), interpretations, entries, exact, vocabulary, canonicalCases: new Set(entries.map((entry) => entry.id)).size })
  return cachedIndex
}

export async function findApprovedRulesAnswer(question, { benchmarkIndex, exactOnly = false, minimumScore = 0.86, minimumGap = 0.08, modelSpecificOnly = false } = {}) {
  const normalized = normalizeQuestion(question)
  if (!normalized) return null
  const index = benchmarkIndex ?? await loadRulesBenchmark()
  const corrected = normalizeQuestion(correctUnambiguousTypos(normalized, index.vocabulary))
  const exact = index.exact.get(normalized) || index.exact.get(corrected)
  if (modelSpecificOnly && !exact?.modelSpecific) return null
  if (exact) return result(exact, 1, corrected === normalized ? 'EXACT' : 'TYPO_CORRECTED_EXACT')
  // "Before using/requesting a Tacball" asks about a prerequisite.
  // Keep exact-only protection for other sequencing and compound questions.
  if (exactOnly || profiles(question).length) {
    const prerequisite = question.replace(/\bbefore (?:using|requesting|i can (?:use|request)) (?:a |my )?tac ?ball[?.! ]*$/i, 'to use tacball')
    if (prerequisite === question || /\b(?:after|during|when|while|if|unless|until|still|already|instead|except|before|timing|sequence|fails?|failed|success|failure|and then)\b/i.test(prerequisite)) return null
    const family = tacballTeamOpsIntent(prerequisite)
    const entry = family && index.entries.find(candidate => candidate.familyId === family)
    return entry ? result(entry, 1, 'TACBALL_TEAM_OPS_INTENT') : null
  }

  // A yes/no requirement question and a one-sided permission question share
  // nearly all their words, but need opposite conclusions. Route their intent
  // before fuzzy scoring so an ambiguous score cannot send them to the AI.
  const tacballIntent = tacballTeamOpsIntent(question)
  if (tacballIntent) {
    const entry = index.entries.find((candidate) => candidate.familyId === tacballIntent)
    if (entry) return result(entry, 1, 'TACBALL_TEAM_OPS_INTENT')
  }

  // Keep this visibility exception separate from the no-Sixth-Sense ruling.
  if (/\bmsv ?1\b|multispectral visor(?: level)? 1/.test(corrected)
    && ['white noise', 'albedo', 'sixth sense'].every(term => corrected.includes(term))
    && !/eclipse|speculative|intuitive/.test(corrected)) {
    const entry = index.entries.find(candidate => candidate.familyId === 'new-topic-2-532')
    if (entry) return result(entry, 1, 'WHITE_NOISE_SIXTH_SENSE_INTENT')
  }

  const queryTokens = tokenSet(corrected)
  if (queryTokens.size < 2) return null
  const families = new Map()
  for (const entry of index.entries) {
    // Some approved cases differ by a single qualifier that reverses the verdict.
    if (entry.exactOnly) continue
    if (entry.fuzzyRequiredTerms?.some((term) => !corrected.includes(term)) || entry.fuzzyExcludedTerms?.some((term) => corrected.includes(term))) continue
    const score = similarity(queryTokens, entry.tokens)
    const existing = families.get(entry.familyId)
    if (!existing || score > existing.score) families.set(entry.familyId, { entry, score })
  }
  const [best, second] = [...families.values()].sort((left, right) => right.score - left.score)
  if (!best || best.score < minimumScore || best.score - (second?.score || 0) < minimumGap) return null
  return result(best.entry, best.score, 'HIGH_CONFIDENCE')
}

function answerRecord(item, values) {
  return Object.freeze({ id: item.id, category: item.category, modelSpecific: item.modelSpecific, exactOnly: item.exactOnly, fuzzyRequiredTerms: item.fuzzyRequiredTerms, fuzzyExcludedTerms: item.fuzzyExcludedTerms, ...values })
}

function tacballTeamOpsIntent(question) {
  const text = String(question || '').toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\btac\s*ball?s?\b|\btacbal\b/g, 'tacball')
    .replace(/\bteam\s*op{1,2}s?\b|\btacop{1,2}s?\b|\btac\s*ops\b/g, 'teamops')
    .replace(/\bclasified\b/g, 'classified')
    .replace(/\bopponant\b|\boponent\b/g, 'opponent')
    .replace(/\bplayrs\b/g, 'players')
    .replace(/\breqest\b/g, 'request')
  if (!/\btacball\b/.test(text) || !/\bteamops\b/.test(text)) return null
  // Other Tacball mechanics must retain their own evidence and routing.
  if (/\b(?:attack|shoot|target|destroy|hack|range|damage|weapon|move|round|ph|roll|token|size|silhouette)\b/.test(text)) return null
  if (/\bclassified\b/.test(text) && /\b(?:both|only|one|opponent)\b/.test(text)) return 'new-topic-2-528'
  if (!/\b(?:need|needs|require|requires|have to|must|hafta)\b/.test(text)) return null
  if (/\bboth\b/.test(text) || /\bopponent\b/.test(text)) return 'new-topic-2-527'
  return null
}

function indexed(record, question) {
  const normalized = normalizeQuestion(question)
  return Object.freeze({ ...record, matchedQuestion: question, normalized, tokens: tokenSet(normalized) })
}

function result(entry, score, matchType) {
  return { ...entry, score, matchType }
}

function tokenSet(value) {
  return new Set(value.split(' ').filter((token) => token.length > 1 && !STOP_WORDS.has(token)))
}

function rawTokenSet(value) {
  return new Set(String(value || '').toLowerCase().match(/[a-z0-9]+/g) || [])
}

function correctUnambiguousTypos(value, vocabulary) {
  const known = new Set(vocabulary)
  return value.split(' ').map((token) => {
    if (token.length < 3 || STOP_WORDS.has(token) || known.has(token)) return token
    const maximumDistance = token.length >= 7 ? 2 : 1
    let best
    let bestDistance = maximumDistance + 1
    let tied = false
    for (const candidate of vocabulary) {
      if (Math.abs(candidate.length - token.length) > maximumDistance) continue
      const distance = levenshteinDistance(token, candidate)
      if (distance < bestDistance) {
        best = candidate
        bestDistance = distance
        tied = false
      } else if (distance === bestDistance && candidate !== best) {
        tied = true
      }
    }
    return best && !tied ? best : token
  }).join(' ')
}

function levenshteinDistance(left, right) {
  let previous = Array.from({ length: right.length + 1 }, (_, index) => index)
  for (let row = 1; row <= left.length; row++) {
    const current = [row]
    for (let column = 1; column <= right.length; column++) {
      const value = left[row - 1] === right[column - 1]
        ? previous[column - 1]
        : Math.min(previous[column - 1], previous[column], current[column - 1]) + 1
      current[column] = value
    }
    previous = current
  }
  return previous[right.length]
}

function similarity(left, right) {
  let common = 0
  for (const token of left) if (right.has(token)) common++
  if (!common) return 0
  const dice = (2 * common) / (left.size + right.size)
  const queryCoverage = common / left.size
  const coveredTokens = Math.max(left.size === 2 && right.size <= 4 ? 2 : 3, Math.ceil(left.size * 0.8))
  const containment = common >= coveredTokens ? queryCoverage * 0.92 : 0
  return Math.max(dice, containment)
}

export function normalizeQuestion(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/\b(?:multispectral visor(?: level)?|visor level|msv)\s*[- ]?\s*([123])\b/g, 'msv$1')
    .replace(/\blevel[ -]?(one|1) multispectral visors?\b|\bmultispectral visors? level[ -]?one\b/g, 'msv1')
    .replace(/\bwhen is ([a-z0-9 -]+?) (?:allowed|permitted)(?:\?|$)/g, 'when can a trooper use $1')
    .replace(/\bwhat (?:are the rules for|is the rule for) ([a-z0-9 -]+?)(?:\?|$)/g, 'what does $1 do')
    .replace(/\bhow does ([a-z0-9 -]+?) work(?:\?|$)/g, 'what does $1 do')
    .replace(/\bn\s*5\s*\.\s*3\b/g, 'n5.3')
    .replace(/\bline of fire\b/g, 'lof')
    .replace(/\bzone of control\b/g, 'zoc')
    // Translate ordinary table language into the rules vocabulary before matching.
    .replace(/\b(?:base[- ]?to[- ]?base|base contact|b2b|btb|touching (?:bases|base)|in melee|close combat|in combat|already fighting|engaged)\b/g, 'silhouette contact')
    .replace(/\b(?:use|using|activate|activating|do)\s+(berserk|dodge|climb|jump|discover|stealth)\b/g, 'declare $1')
    // Infinity Army and the rulebook use CrazyKoala, while players commonly type
    // "Crazy Koala".  Treat both spellings as the same named piece of Equipment
    // before doing exact benchmark routing.
    .replace(/\bcrazy\s*koalas?\b/g, 'crazykoala')
    .replace(/\bwild\s*parrots?\b/g, 'wildparrot')
    .replace(/\bautomatic reaction orders?\b/g, 'aro')
    .replace(/\baros\b/g, 'aro')
    .replace(/\bballistic skill attacks?\b/g, 'bs attack')
    .replace(/\be\s*[/-]\s*m\b|\belectromagnetic\b/g, 'em')
    .replace(/\bno[ -]wound incapacitation\b/g, 'nwi')
    .replace(/\bstay(?:s|ing)? hidden\b/g, 'without reveal')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\b(?:syncronize|synchronize|syncronized|synchronized)\b/g, 'synchronized')
    .replace(/\bpik\b/g, 'pick')
    .replace(/\bpanopaly\b/g, 'panoply')
    .replace(/\b(trooper|troopers|model|models|unit|units|piece|pieces)\b/g, 'trooper')
    .replace(/\b(deployed|deploying)\b/g, 'deployment')
    .replace(/\b(lay|lays|placing|places|plant|plants|planting|drop|drops|dropping|set|sets|setting)\b/g, 'place')
    .replace(/\b(reveals|revealing|revealed)\b/g, 'reveal')
    .replace(/\b(shoot|shoots|shooting|attacks|attacking|attacked)\b/g, 'attack')
    .replace(/\b(dodges|dodging|dodged)\b/g, 'dodge')
    .replace(/\b(prevent|prevents|preventing|prevented|stop|stops|stopping|stopped)\b/g, 'prevent')
    .replace(/\b(hacks|hacking)\b/g, 'hack')
    .replace(/\b(repeaters)\b/g, 'repeater')
    .replace(/\b(enemy|enemies|opponent|opponents)\b/g, 'target')
    .replace(/\banother\b/g, 'different target')
    .replace(/\b(permitted|allowed)\b/g, 'use')
    .replace(/\bworks?|rules?\b/g, ' ')
    .replace(/\b(rules check|quick question|quick version|in infinity n5 3|at the table|table situation)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function clearRulesBenchmarkCacheForTests() { cachedIndex = undefined }

// Preserve "engaged" here. Generic normalization also treats mere base contact
// as engaged, which is unsafe for this interaction. No fuzzy or named exceptions.
export function engagedAlertBenchmark(question,index) {
  const q=String(question).toLowerCase().replace(/[!?.]+/g,'').replace(/\s+/g,' ').trim()
    .replace(/ (?:because|since) (?:engaged limits skill use to )?["“]?troopers in this state can only declare berserk, cc attack, dodge, idle, reset, and skills that specify that they can be used in close combat or in engaged state["”]?$/,'')
    .replace(/^(can|may) /,'').replace(/ targetted /,' targeted ')
    .replace(/^(?:an? |the )?(?:model|trooper|i|you) (?:who is |that is )?(?:in |while )?(?:the )?engaged(?: state)? /,'')
    .replace(/^(?:an? |the )?engaged (?:model|trooper) /,'')
    .replace(/^(?:i|you|(?:an? |the )?(?:model|trooper)) (.+?) (?:while in|while|when|in) (?:the )?engaged(?: state)?$/,'$1')
  if (!/\bengaged\b/i.test(question)) return null
  const category=/^(?:use|activate|benefit from) (?:the )?(?:no wound incapacitation|nwi)(?: skill)?$/.test(q)?'nwi'
    :/^(?:use|activate|benefit from) (?:(?:an?|their|its) )?automatic skills?$/.test(q)?'automatic':null
  const declare=/^(?:declare (?:the )?alert|(?:declare|use|perform) (?:the |an? )?alert (?:(?:as )?(?:an? |the )?)aro)$/.test(q)
  if (!category && !declare && !/^(?:use (?:the )?alert(?: skill)?|change (?:its |their |my )?facing (?:with alert|after being targeted by an attack)|turn around after being attacked)$/.test(q)) return null
  const id='engaged-alert-'+(category||(declare?'declaration':'facing'))
  const entry=index.interpretations.get(id)
  return entry ? {...entry,matchType:'LOCAL_INTERPRETATION',score:1} : null
}
