import { validateImportedDraw } from '../../shared/season2-core.mjs'
import trustedCatalog from './season2-catalog.json'

export const season2Parents = [
  { id: 'main', label: 'Main Men' },
  { id: 'pga', label: 'Proving Grounds A' },
  { id: 'pgb', label: 'Proving Grounds B' },
  { id: 'pgc', label: 'Proving Grounds C' },
] as const

export type ParentId = typeof season2Parents[number]['id']
export type Subdivision = 'A' | 'B'
export type PreviewPlayer = { id: string; name: string; parent: ParentId; subdivision: Subdivision }
export type PreviewOption = { id: string; name: string; url: string; missionIds?: string[]; assignedMissionId?: string }
export type PreviewRound = { id: string; number: number; start: string; end: string; missions: PreviewOption[]; maps: PreviewOption[] }
export type PreviewFixture = {
  id: string; roundId: string; parent: ParentId; subdivision: Subdivision
  kind: 'match' | 'bye'; playerA: string; playerB: string | null; status: 'scheduled' | 'bye'
}
export type Season2PreviewData = {
  schemaVersion: 1; eventId: 'event-league-season-2'; drawVersion: string; seed: string; label: string
  players: PreviewPlayer[]; rounds: PreviewRound[]; fixtures: PreviewFixture[]
}

const windows = [
  ['2027-01-01', '2027-01-14'], ['2027-01-15', '2027-01-28'], ['2027-01-29', '2027-02-11'],
  ['2027-02-12', '2027-02-25'], ['2027-02-26', '2027-03-11'],
]
function fail(message: string): never { throw new Error(message) }
function row(value: unknown, allowed: string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail('Invalid preview record.')
  const record = value as Record<string, unknown>
  if (Object.keys(record).some(key=>!allowed.includes(key))) fail('Unexpected field in preview JSON.')
  return record
}
function str(value: unknown, label: string, max = 120): string {
  if (typeof value !== 'string' || !value.trim() || value.length > max || /[\u0000-\u001f\u007f]/u.test(value)) fail('Invalid ' + label + '.')
  return value
}
function array(value: unknown, label: string, max: number): unknown[] {
  if (!Array.isArray(value) || value.length > max) fail('Invalid ' + label + '.')
  return value
}
function parent(value: unknown): ParentId {
  if (!season2Parents.some(p => p.id === value)) fail('Unknown division.')
  return value as ParentId
}
function subdivision(value: unknown): Subdivision {
  if (value !== 'A' && value !== 'B') fail('Unknown subdivision.')
  return value
}
function safeUrl(value: unknown, kind: 'mission' | 'map'): string {
  const url = str(value, 'option URL', 600)
  if (kind==='map' && /^(?:https:\/\/lobo-infinity-portal\.vercel\.app)?\/maps\/[a-z0-9-]+\/?$/.test(url)) return url
  if (kind==='mission' && /^(?:https:\/\/lobo-infinity-portal\.vercel\.app)?\/missions\/[a-zA-Z0-9_-]+\/?$/.test(url)) return url
  if (kind==='mission' && /^https:\/\/infinitygeist\.com\/mission\/s18_[a-z0-9_]+\/?$/.test(url)) return url
  return fail('Option link must be a verified Portal map or mission reference.')
}
function parseOption(value: unknown, kind: 'mission' | 'map'): PreviewOption {
  const v = row(value, kind==='map'?['id','name','url','missionIds','assignedMissionId']:['id','name','url'])
  return {
    id: str(v.id, 'option ID'), name: str(v.name, 'option name'), url: safeUrl(v.url,kind),
    ...(v.missionIds === undefined ? {} : {missionIds: array(v.missionIds, 'compatible mission IDs', 40).map(x => str(x, 'mission ID'))}),
    ...(kind==='map'?{assignedMissionId:str(v.assignedMissionId,'assigned mission ID')}:{}),
  }
}
function unique(values: string[], what: string) { if (new Set(values).size !== values.length) fail('Duplicate ' + what + '.') }

/** Strictly parse, copy only expected public fields, and validate the whole schedule before display. */
export function parseSeason2Preview(value: unknown): Season2PreviewData {
  const v = row(value,['schemaVersion','eventId','drawVersion','seed','label','players','rounds','fixtures'])
  if (v.schemaVersion !== 1 || v.eventId !== 'event-league-season-2') fail('This is not a Season 2 test fixture (schema 1).')
  const players = array(v.players, 'players', 40).map(raw => {
    const p = row(raw,['id','name','parent','subdivision'])
    return {id: str(p.id, 'player ID'), name: str(p.name, 'player name'), parent: parent(p.parent), subdivision: subdivision(p.subdivision)}
  })
  if (players.length !== 40) fail('The draw must have 40 players.')
  unique(players.map(p => p.id), 'player ID')
  unique(players.map(p => p.name.trim().toLowerCase()), 'player name')
  for (const {id} of season2Parents) for (const group of ['A', 'B']) {
    if (players.filter(p => p.parent === id && p.subdivision === group).length !== 5) fail('Each subdivision must contain five players.')
  }
  const rounds = array(v.rounds, 'rounds', 5).map(raw => {
    const r = row(raw,['id','number','start','end','missions','maps'])
    if (typeof r.number !== 'number' || !Number.isInteger(r.number) || r.number < 1 || r.number > 5) fail('Invalid round number.')
    const [start, end] = windows[r.number - 1]
    if (r.start !== start || r.end !== end) fail('Round dates do not match the five existing windows.')
    const missions = array(r.missions, 'missions', 2).map(x=>parseOption(x,'mission'))
    const maps = array(r.maps, 'maps', 4).map(x=>parseOption(x,'map'))
    if (!((missions.length===0&&maps.length===0)||(missions.length===2&&maps.length===4))) fail('A round must have two missions and four compatible map choices, or no assignments yet.')
    for (const map of maps) if (!map.assignedMissionId || !map.missionIds?.includes(map.assignedMissionId) || !missions.some(m=>m.id===map.assignedMissionId)) fail('A selected map must belong to one compatible selected mission.')
    for(const mission of missions) if(maps.filter(map=>map.assignedMissionId===mission.id).length!==2) fail('Each selected mission must have exactly two map choices.')
    return {id: str(r.id, 'round ID'), number: r.number, start, end, missions, maps}
  }).sort((a,b) => a.number-b.number)
  if (rounds.length !== 5) fail('The season has five rounds.')
  unique(rounds.map(r => r.id), 'round ID')
  unique(rounds.map(r => String(r.number)), 'round number')
  unique(rounds.flatMap(r => r.missions.map(m => m.id)), 'mission across rounds')
  unique(rounds.flatMap(r => r.maps.map(m => m.id)), 'map across rounds')
  const lookup = new Map(players.map(p => [p.id,p]))
  const fixtures = array(v.fixtures, 'fixtures', 120).map(raw => {
    const f = row(raw,['id','roundId','parent','subdivision','kind','playerA','playerB','status']), p = parent(f.parent), s = subdivision(f.subdivision)
    const id = str(f.id, 'fixture ID'), roundId = str(f.roundId, 'round ID')
    const playerA = str(f.playerA, 'player A ID')
    const a = lookup.get(playerA)
    if (!rounds.some(r => r.id === roundId) || a?.parent !== p || a?.subdivision !== s) fail('Invalid fixture assignment.')
    if (f.kind === 'bye' && (f.playerB !== null || f.status !== 'bye')) fail('A bye must have only one player.')
    if (f.kind !== 'bye' && f.kind !== 'match') fail('Unknown fixture kind.')
    const playerB = f.kind === 'bye' ? null : str(f.playerB, 'player B ID')
    if (f.kind === 'match') {
      const b = lookup.get(playerB!)
      if (f.status !== 'scheduled' || playerA === playerB || b?.parent !== p || b?.subdivision !== s) fail('Match crosses subdivisions or has an invalid opponent.')
    }
    return {id, roundId, parent: p, subdivision:s, kind:f.kind, playerA, playerB, status:f.kind === 'bye' ? 'bye' : 'scheduled'} as PreviewFixture
  })
  if (fixtures.length !== 120) fail('The draw must contain 80 matches and 40 byes.')
  unique(fixtures.map(f => f.id), 'fixture ID')
  unique(fixtures.filter(f=>f.kind==='match').map(f=>[f.playerA,f.playerB!].sort().join('\u0000')), 'opponent pair')
  for (const r of rounds) for (const {id} of season2Parents) for (const s of ['A','B']) {
    const group = fixtures.filter(f => f.roundId===r.id && f.parent===id && f.subdivision===s)
    if (group.filter(f=>f.kind==='match').length!==2 || group.filter(f=>f.kind==='bye').length!==1) fail('Each group needs two fixtures and a bye per round.')
    unique(group.flatMap(f=>f.playerB ? [f.playerA,f.playerB] : [f.playerA]), 'player appearance in round')
  }
  for (const p of players) {
    const group = fixtures.filter(f=>f.playerA===p.id || f.playerB===p.id)
    if (group.filter(f=>f.kind==='match').length!==4 || group.filter(f=>f.kind==='bye').length!==1) fail('Each player needs four unique matches and one bye.')
  }
  const result: Season2PreviewData = {schemaVersion:1,eventId:'event-league-season-2',drawVersion:str(v.drawVersion,'draw version'),seed:str(v.seed,'draw seed'),label:str(v.label,'fixture label'),players,rounds,fixtures}
  validateImportedDraw(result,trustedCatalog,{requireOptions:false})
  return result
}
