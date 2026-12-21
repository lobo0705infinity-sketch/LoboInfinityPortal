import assert from 'node:assert/strict'
import { selectRefreshCandidates } from '../api/army-intelligence-refresh-worker.mjs'
import { buildTacticalAnalysis } from '../src/services/armyIntelligenceTacticalAnalysis.ts'
import { ARMY_INTELLIGENCE_PIPELINE_VERSION, ARMY_INTELLIGENCE_TACTICAL_SCHEMA_VERSION, snapshotHasCompleteTacticalMetadata } from './army-intelligence-snapshot-schema.mjs'

const source = { armyCodeHash: 'hash', snapshotKey: 'casual:82:winner:defuser:hash' }
const weapon = (name: string, burst: number) => ({ name, burst, burstStatus: 'canonical', source: 'iad-fixture' })
const profile = (combinedId: string, unit: string, bs: number, weapons: Array<{ name: string; burst: number }>, skills: string[] = []) => ({
  bs, cc: 10, combatGroup: 1, combinedId, unit, profile: unit, skills, equipment: [], weapons: weapons.map((item) => item.name),
  weaponProfiles: weapons.map((item) => weapon(item.name, item.burst)), fireteamEligibility: { state: 'verified-false', verified: false, teams: [] },
  chainOfCommand: false, doctor: false, engineer: false, forwardObserver: false, hacker: false, lieutenant: false,
  orderTypes: ['regular'], points: 1, specialist: false, structure: null, swc: 0, troopType: 'MI', wounds: 1,
})
const decoded = {
  armyCode: 'fixture', decoderVersion: 'army-intelligence-decoder-v5', pipelineVersion: ARMY_INTELLIGENCE_PIPELINE_VERSION, tacticalSchemaVersion: ARMY_INTELLIGENCE_TACTICAL_SCHEMA_VERSION,
  enrichment: { status: 'complete', equipmentNormalizationVersion: 2 }, faction: 'Ariadna', sectorial: 'USAriadna Ranger Force', listName: 'Bald Burgers',
  totals: { combatGroups: 1, points: 300, swc: 5 }, orderCounts: { regular: 10, irregular: 0, impetuous: 0, lieutenant: 1 },
  combatGroups: [{ combatGroup: 1, entries: [
    profile('304-777-1-4-1', 'UNKNOWN RANGER', 13, [{ name: 'AP Spitfire', burst: 4 }], ['Courage', 'Mimetism [-3]', 'Tactical Awareness']),
    profile('304-775-1-2862-1', 'BLACKJACK AP HMG', 13, [{ name: 'AP Heavy Machine Gun', burst: 4 }, { name: 'Panzerfaust', burst: 1 }]),
    profile('304-775-1-2863-1', 'BLACKJACK T2 SNIPER', 13, [{ name: 'T2 Sniper Rifle', burst: 2 }]),
    profile('304-232-1-4-1', 'MINUTEMAN', 13, [{ name: 'Missile Launcher', burst: 1 }]),
    profile('304-230-1-5-1', 'GRUNT', 11, [{ name: 'AP Sniper Rifle', burst: 2 }]),
  ] }],
}
const current = { armyCodeHash: 'hash', decoderVersion: 'army-intelligence-decoder-v5', pipelineVersion: ARMY_INTELLIGENCE_PIPELINE_VERSION, hasProfileMetadata: true, hasTacticalMetadata: true, status: 'decoded' }

assert.deepEqual(selectRefreshCandidates([source], new Map([[source.snapshotKey, current]])), [source], 'missing schema version must invalidate an otherwise current snapshot')
assert.deepEqual(selectRefreshCandidates([source], new Map([[source.snapshotKey, { ...current, tacticalSchemaVersion: 'army-intelligence-tactical-v4' }]])), [source], 'v4 snapshots must be stale under v5')
assert.deepEqual(selectRefreshCandidates([source], new Map([[source.snapshotKey, { ...current, tacticalSchemaVersion: 'army-intelligence-tactical-v2' }]])), [source], 'v2 snapshots must be stale under v5')
const deterministicInvalidError = 'Invalid IDs in Army Code: Infinity-Data deterministically rejected an out-of-date unit option.'
assert.deepEqual(selectRefreshCandidates([source], new Map([[source.snapshotKey, { ...current, error: deterministicInvalidError, status: 'failed', tacticalSchemaVersion: ARMY_INTELLIGENCE_TACTICAL_SCHEMA_VERSION }]])), [], 'confirmed invalid codes already attempted under v7 must not block later valid work or publication')
assert.deepEqual(selectRefreshCandidates([source], new Map([[source.snapshotKey, { ...current, error: 'temporary decoder failure', status: 'failed', tacticalSchemaVersion: ARMY_INTELLIGENCE_TACTICAL_SCHEMA_VERSION }]])), [source], 'unconfirmed failures must remain retryable')
assert.deepEqual(selectRefreshCandidates([source], new Map([[source.snapshotKey, { ...current, status: 'failed', tacticalSchemaVersion: 'army-intelligence-tactical-v4' }]])), [source], 'older-schema failures receive one v5 retry')
assert.deepEqual(selectRefreshCandidates([source], new Map([[source.snapshotKey, { ...current, pipelineVersion: 'army-intelligence-pipeline-v0', tacticalSchemaVersion: ARMY_INTELLIGENCE_TACTICAL_SCHEMA_VERSION }]])), [source], 'older pipeline generation must invalidate an otherwise complete snapshot')
assert.deepEqual(selectRefreshCandidates([source], new Map([[source.snapshotKey, { ...current, tacticalSchemaVersion: ARMY_INTELLIGENCE_TACTICAL_SCHEMA_VERSION, hasTacticalMetadata: false }]])), [source], 'incomplete tactical metadata must bypass normal freshness')

const list = { ...source, pipelineVersion: ARMY_INTELLIGENCE_PIPELINE_VERSION, tacticalSchemaVersion: ARMY_INTELLIGENCE_TACTICAL_SCHEMA_VERSION, status: 'decoded', decoded }
assert.equal(snapshotHasCompleteTacticalMetadata(list), true)
assert.equal(snapshotHasCompleteTacticalMetadata({ ...list, decoded: { ...decoded, enrichment: { status: 'complete' } } }), false, 'previously enriched equipment must be refreshed from the official profile')
assert.equal(snapshotHasCompleteTacticalMetadata({ ...list, decoded: { ...decoded, combatGroups: [{ combatGroup: 1, entries: [{ ...decoded.combatGroups[0].entries[0], bs: null }] }] } }), false)
assert.equal(snapshotHasCompleteTacticalMetadata({ ...list, decoded: { ...decoded, combatGroups: [{ combatGroup: 1, entries: [{ ...decoded.combatGroups[0].entries[0], weaponProfiles: [{ name: 'AP Spitfire', burst: null, burstStatus: 'unknown' }] }] }] } }), false)

const analysis = buildTacticalAnalysis([list] as never)
const apex = analysis.categories.find((category) => category.id === 'apex')!.profiles
const aro = analysis.categories.find((category) => category.id === 'disposableAro')!.profiles
assert.ok(apex.some((item) => item.unit === 'UNKNOWN RANGER' && item.gunfighter && item.weapons.some((item) => item.name === 'AP Spitfire' && item.burst === 4)))
assert.equal(analysis.categories.some((category) => category.id === 'competent'), false, 'Benchmark rankings replace the legacy Competent Gunfighters section')
for (const expected of ['BLACKJACK AP HMG', 'BLACKJACK T2 SNIPER', 'MINUTEMAN']) assert.ok(aro.some((item) => item.unit === expected), `${expected} must retain its Grade B-or-better ARO rating`)
assert.ok(!aro.some((item) => item.unit === 'GRUNT'), 'a non-linkable Grade D Grunt must not be presented as a benchmark-qualified ARO piece')
const hiddenAnalysis = buildTacticalAnalysis([{ ...list, decoded: { ...decoded, combatGroups: [{ combatGroup: 1, entries: [profile('hidden', 'HIDDEN SCOUT', 11, [{ name: 'Rifle', burst: 3 }], ['Hidden Deployment'])] }] } }] as never)
assert.ok(hiddenAnalysis.categories.find((category) => category.id === 'alternative')!.profiles.some((item) => item.unit === 'HIDDEN SCOUT'), 'Hidden Deployment categorization remains intact')

console.log('Army Intelligence refresh pipeline passed (schema invalidation, stale selection, metadata completeness, exact USAriadna tactical recovery).')

import { verifyWrite } from '../api/army-intelligence-refresh-worker.mjs'
const written = { ...current, tacticalSchemaVersion: ARMY_INTELLIGENCE_TACTICAL_SCHEMA_VERSION, snapshotKey: source.snapshotKey, decodedAt: '2026-12-21T15:00:00.000Z' }
assert.equal(verifyWrite(written, written, {updated:1}).persisted, true)
for (const change of [{decodedAt:'2026-12-21T14:00:00Z'}, {status:'failed'}, {hasTacticalMetadata:false}, {armyCodeHash:'other'}]) {
  assert.equal(verifyWrite(written, {...written,...change}, {updated:1}).persisted, false)
}
assert.equal(verifyWrite(written, written, {updated:1,rejectedSnapshots:[written]}).persisted, false)
assert.equal(verifyWrite(written, written, {updated:0}).persisted, false)
