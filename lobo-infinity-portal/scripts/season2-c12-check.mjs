// Run with no arguments in CI, or pass the original and (optionally) updated
// public events.json snapshots to check the actual frozen matchups.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import { EVENT_ID, PARENTS, makeDraw, expandSeason2C, validateDraw, validateImportedDraw, resolveFixture } from '../shared/season2-core.mjs'

const plain = value => JSON.parse(JSON.stringify(value))
const sourceText = fs.readFileSync(new URL('../backend/Season2Draw.gs', import.meta.url), 'utf8')
const { core, catalog } = vm.runInNewContext(sourceText + '\n;({core: SEASON2_CORE_, catalog: SEASON2_CATALOG_})')

function sample() {
  const names = Object.fromEntries(PARENTS.map(p => [p, Array.from({ length: 10 }, (_, i) => p + '-example-' + i)]))
  const all = plain(catalog), used = new Set(), roundOptions = []
  const pool = all.missions.filter(m => all.maps.filter(w => w.missionIds.includes(m.id)).length >= 2)
  for (let i = 0; i < 10; i += 2) {
    const missions = pool.slice(i, i + 2), maps = []
    for (const m of missions) {
      const pair = all.maps.filter(w => w.missionIds.includes(m.id) && !used.has(w.id)).slice(0, 2)
      for (const map of pair) {
        used.add(map.id)
        maps.push({ ...map, assignedMissionId: m.id })
      }
    }
    roundOptions.push({ missions, maps })
  }
  return makeDraw(names, 'c12-example', { roundOptions, requireOptions: true })
}

function readDraw(file) {
  const obj = JSON.parse(fs.readFileSync(file, 'utf8'))
  if (!obj.data) return obj
  const events = obj.data.filter(event => event.id === EVENT_ID)
  assert.equal(events.length, 1)
  return events[0].season2Draw
}

const before = process.argv[2] ? readDraw(process.argv[2]) : sample()
const original = plain(before)
const legacy = { players: 40, subdivisions: 8, rounds: 5, matches: 80, byes: 40 }
const expanded = { players: 42, subdivisions: 8, rounds: 5, matches: 90, byes: 30 }
assert.deepEqual(validateImportedDraw(before, catalog), legacy)
const after = expandSeason2C(before)
assert.deepEqual(before, original)
assert.deepEqual(after, plain(core.expandSeason2C(before)))
if (process.argv[3]) assert.deepEqual(readDraw(process.argv[3]), after)
assert.deepEqual(validateImportedDraw(after, catalog), expanded)
assert.deepEqual(plain(core.validateImportedDraw(after, catalog)), expanded)
assert.throws(() => expandSeason2C(after))
assert.deepEqual(after.rounds, before.rounds)
assert.deepEqual(after.players.slice(0, 40), before.players)
assert.deepEqual(after.players.slice(40), [
  { id: 'pgc-11', name: 'Viper 6', parent: 'pgc', subdivision: 'A' },
  { id: 'pgc-12', name: 'Disbensable', parent: 'pgc', subdivision: 'B' }
])
let kept = 0, retainedByes = 0, replacements = 0
for (const [i, old] of before.fixtures.entries()) {
  const f = after.fixtures[i]
  if (old.kind === 'match' || old.parent !== 'pgc') {
    assert.deepEqual(f, old)
    if (old.kind === 'match') kept++
    else retainedByes++
  } else {
    const playerB = old.subdivision === 'A' ? 'pgc-11' : 'pgc-12'
    const id = old.id.replace('bye:' + old.playerA, [old.playerA, playerB].sort().join('|'))
    assert.deepEqual(f, { ...old, id, playerB, kind: 'match', status: 'scheduled' })
    replacements++
  }
  if (f.kind !== 'match') continue
  const r = after.rounds.find(r => r.id === f.roundId)
  for (const [playerId, opponentId] of [[f.playerA, f.playerB], [f.playerB, f.playerA]]) {
    const request = {
      eventId: EVENT_ID, drawVersion: after.drawVersion, roundId: r.id, fixtureId: f.id, playerId, opponentId,
      proposedDate: r.start, playedDate: r.end, mapId: r.maps[0].id, missionId: r.maps[0].assignedMissionId
    }
    const actor = { authorizedContext: true, actorId: playerId, testOnly: true }
    for (const action of ['arrange', 'report']) {
      const result = resolveFixture(after, request, action, actor)
      assert.equal(result.fixtureId, f.id)
      assert.deepEqual(plain(core.resolveFixture(after, request, action, actor)), result)
    }
  }
}
assert.deepEqual([kept, retainedByes, replacements], [80, 30, 10])
for (const mutate of [
  d => d.players.pop(),
  d => d.players[40].name = 'Disbensable',
  d => d.players[41].name = 'Different player',
  d => d.players[40].subdivision = 'B',
  d => d.players[41].parent = 'pgb',
  d => d.drawVersion = before.drawVersion,
  d => d.rounds[0].start = '2027-01-02',
  d => d.rounds[1].maps = d.rounds[0].maps,
  d => d.fixtures[1] = d.fixtures[0],
  d => {
    const f = d.fixtures.find(x => x.playerB === 'pgc-11')
    f.playerB = 'pgc-12'
    f.id = f.id.replace('pgc-11', 'pgc-12')
  },
  d => {
    const i = d.fixtures.findIndex(x => x.playerB === 'pgc-11')
    d.fixtures[i] = before.fixtures[i]
  }
]) {
  const changed = plain(after)
  mutate(changed)
  assert.throws(() => validateDraw(changed))
  assert.throws(() => core.validateDraw(changed))
}
const started = plain(before)
Object.assign(started.fixtures.find(f => f.kind === 'match'), { status: 'completed', resultId: 'game-1' })
assert.throws(() => expandSeason2C(started))
console.log('PASS Season 2 C expansion: 80 original matches and 30 non-C byes preserved, 10 C byes filled, 90 valid fixtures for both participants, shared and Apps Script checks agree.')
