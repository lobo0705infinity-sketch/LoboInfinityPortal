import fs from 'node:fs'

const base = 'https://ecwefvuvauaqpary.public.blob.vercel-storage.com/public-snapshots/20260831T045141Z/'
const source = fs.readFileSync(new URL('../src/public/SnapshotArmyIntelligence.tsx', import.meta.url), 'utf8')
const authenticatedSource = fs.readFileSync(new URL('../src/pages/ArmyIntelligence.tsx', import.meta.url), 'utf8')
const css = fs.readFileSync(new URL('../src/public/SnapshotArmyIntelligence.css', import.meta.url), 'utf8')
const app = fs.readFileSync(new URL('../src/public/SnapshotPublicApp.tsx', import.meta.url), 'utf8')

const [summaryResponse, detailResponse] = await Promise.all([
  fetch(`${base}army-intelligence-summary.json`),
  fetch(`${base}army-intelligence-detail.json`),
])
assert(summaryResponse.ok, 'summary Blob readable')
assert(detailResponse.ok, 'detail Blob readable')
const summaryEnvelope = await summaryResponse.json()
const detailEnvelope = await detailResponse.json()
const summary = summaryEnvelope.data?.[0]
const groups = detailEnvelope.data

assert(summaryEnvelope.snapshotId === '20260831T045141Z', 'summary snapshot identity')
assert(detailEnvelope.snapshotId === '20260831T045141Z', 'detail snapshot identity')
assert(summary?.available === true, 'summary availability')
assert(Number.isInteger(summary?.decodedLists), 'decoded count schema')
assert(Array.isArray(summary?.options) && summary.options.length > 0, 'selector option schema')
assert(Array.isArray(groups) && groups.length === summary.options.length, 'detail group schema')
assert(groups.every((group) => typeof group.faction === 'string' && Array.isArray(group.lists) && Array.isArray(group.armyLists)), 'detail group fields')

const decoded = groups.flatMap((group) => group.lists).filter((list) => list.decoded)
const entries = decoded.flatMap((list) => list.decoded.combatGroups.flatMap((group) => group.entries))
assert(decoded.length > 0, 'decoded detail lists')
assert(entries.length > 0, 'unit/profile entries')
assert(entries.some((entry) => entry.skills?.length), 'skills filter data')
assert(entries.some((entry) => entry.weapons?.length), 'weapons filter data')
assert(entries.some((entry) => entry.troopType), 'troop type filter data')
assert(decoded.some((list) => list.mission), 'mission intelligence data')
assert(decoded.some((list) => list.result || list.results?.length), 'result filter data')
assert(groups.some((group) => group.armyLists.some((list) => list.playerDisplayName && list.submissionDate)), 'public list explorer data')

const report = fs.readFileSync(new URL('../src/public/ArmyReport.tsx', import.meta.url),'utf8')
const ranks = fs.readFileSync(new URL('../src/public/ArmyRankings.tsx', import.meta.url),'utf8')
for (const title of ['Scout an Army','Build an Army','Model Rankings','Meta Statistics']) assert(source.includes(title), title)
assert(source.includes("import('./ArmyReport')") && !source.includes('army-intelligence-detail'), 'lazy report')
assert(report.includes('army-intelligence-detail') && report.includes('armyFiles'), 'full and faction snapshots')
for(const title of ['Winning','Even','Losing','No linked games','Role coverage','Fireteams','Example lists']) assert(report.includes(title), title)
for(const title of ['Gunfighters','ARO','Mobility','Close combat']) assert(ranks.includes(title),title)
assert(css.includes('@media') && app.includes('SnapshotArmyIntelligence'), 'responsive public route')
for (const forbidden of ['apiClient', 'UrlFetch', 'decoder', 'refreshArmy', 'publicArmyWorkspace', 'preparedProjection', 'armyCode']) {
  assert(!(source+report+ranks).includes(forbidden), `forbidden dependency absent: ${forbidden}`)
}
const keyText = JSON.stringify(groups).toLowerCase()
assert(!keyText.includes('armycode'), 'raw Army Code absent')

console.log(`Snapshot Army Intelligence regression passed: ${summary.options.length} groups, ${decoded.length} decoded lists, ${entries.length} entries.`)

function assert(condition, label) {
  if (!condition) throw new Error(`FAIL: ${label}`)
}
