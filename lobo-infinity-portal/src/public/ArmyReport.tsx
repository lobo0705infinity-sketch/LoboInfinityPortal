import { useEffect, useMemo, useState, lazy, Suspense } from 'react'
import { Link } from 'react-router-dom'
import { repairArmyList } from '../../bot/profile-audit.mjs'
import { getPinnedPublicSnapshot, getPublicSnapshotDataset } from '../services/publicSnapshot'
import { buildArmyListsFactionPath } from '../services/armyIntelligenceNavigation'
import type { ArmyIntelligenceList as List, ArmyIntelligenceDecodedEntry as Entry } from '../services/api'
import { useSnapshotData } from './useSnapshotData'
import { eligibleLevel2Teams } from '../../bot/fireteam-list-eligibility.mjs'
import { normalizeArmyForDisplay } from '../services/armyIdentity'
const Rankings = lazy(() => import('./ArmyRankings'))
export type Group = {
  faction: string
  lists: List[]
  armyLists: { id: string; armyName: string; armyLink: string; player: string; submissionDate: string }[]
}
const cache = new Map<string, Promise<Group[]>>()
async function load(name: string) {
  const ptr = (await getPinnedPublicSnapshot()) as { snapshotId: string; armyFiles?: Record<string, string> }
  const hash = ptr.armyFiles?.[name]
  const key = ptr.snapshotId + ':' + name
  if (!cache.has(key)) {
    const promise = (async () => {
      if (name && hash && /^[a-f0-9]{64}$/.test(hash)) {
        try {
          const response = await fetch(
            'https://ecwefvuvauaqpary.public.blob.vercel-storage.com/public-snapshots/army-v1/' + hash + '.json',
            { signal: AbortSignal.timeout(9000) },
          )
          if (response.ok) {
            const group = await response.json()
            if (group.faction === name && Array.isArray(group.lists)) return [group]
          }
        } catch {
          /* Older publications still have a complete dataset. */
        }
      }
      const groups = await getPublicSnapshotDataset<Group[]>('army-intelligence-detail')
      return groups.filter((g) => !name || g.faction === name)
    })()
    cache.set(key, promise)
    promise.catch(() => cache.delete(key))
  }
  return cache.get(key)!
}
export default function Report({ faction, view }: { faction: string; view: string }) {
  const [groups, update] = useState<Group[]>()
  const [attempt, retry] = useState(0)
  const [error, fail] = useState(false)
  useEffect(() => {
    let active = true
    fail(false)
    load(faction).then(
      (rows) => {
        if (active) update(rows)
      },
      () => {
        if (active) fail(true)
      },
    )
    return () => {
      active = false
    }
  }, [attempt, faction])
  const rows = useMemo(
    () =>
      groups?.map((g) => ({
        ...g,
        lists: g.lists.filter((l) => l.status === 'decoded' && l.decoded).map((l) => repairArmyList(l) as List),
      })),
    [groups],
  )
  if (error) return <button onClick={() => retry(attempt + 1)}>Unable to load report · Retry</button>
  if (!rows) return <p role="status">Loading {faction || 'all armies'}…</p>
  if (!rows.length) return <p>No matching lists.</p>
  if (view === 'meta') return <Meta groups={rows} factionFilter={faction} />
  if (view === 'rank')
    return (
      <Suspense fallback={<p>Loading benchmarks…</p>}>
        <Rankings groups={rows} />
      </Suspense>
    )
  return <Study group={rows[0]} scout={view === 'scout'} />
}
const entries = (l: List) => l.decoded!.combatGroups.flatMap((g) => g.entries)
const distinct = (a: string[]) => Array.from(new Set(a.filter(Boolean))).sort()
const nameOf = (e: Entry) => e.unit || e.profile || 'Unknown'
const flags = (e: Entry) => [...e.skills, ...e.weapons, ...e.equipment].join(' ')
const threats: [string, string, (e: Entry) => boolean][] = [
  [
    'Attack pieces',
    'Keep a covered route around long fire lanes.',
    (e) => /HMG|Spitfire|Feuerbach|Red Fury|HRL|Heavy Rocket/i.test(flags(e)),
  ],
  [
    'ARO threats',
    'Plan a second route before crossing open lanes.',
    (e) => /Total Reaction|Neurocinetics|Sniper|Missile Launcher|Flash Pulse|Feuerbach/i.test(flags(e)),
  ],
  [
    'Camouflage & hidden deployment',
    'Keep a Discover option near the midfield.',
    (e) => /Camouflage|Hidden Deployment|Impersonation/i.test(flags(e)),
  ],
  [
    'Hacking & repeaters',
    'Check repeater coverage before moving hackable troops.',
    (e) => e.hacker || /Repeater|Pitcher|Hacking Device/i.test(flags(e)),
  ],
  ['Airborne deployment', 'Cover your back line and table edges.', (e) => /Combat Jump|Parachutist/i.test(flags(e))],
  [
    'Smoke & visors',
    'Check for visors before relying on smoke.',
    (e) => /Smoke|Eclipse|Multispectral Visor|MSV/i.test(flags(e)),
  ],
  [
    'Close combat',
    'Keep room to retreat around corners.',
    (e) => (e.cc ?? 0) >= 20 || /Martial Arts|Berserk/i.test(flags(e)),
  ],
  ['Lieutenant profiles', 'These are historical profiles. The opponent’s Lieutenant is unknown.', (e) => e.lieutenant],
]
function confidence(n: number, p: number) {
  return n >= 50 && p >= 10 ? 'Strong' : n >= 25 && p >= 5 ? 'Moderate' : n >= 10 && p >= 3 ? 'Developing' : 'Limited'
}
function counts(sets: string[][]) {
  const m = new Map<string, number>()
  for (const s of sets) for (const item of new Set(s)) m.set(item, (m.get(item) || 0) + 1)
  return [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
}
function details(e: Entry) {
  return [e.profile, e.points + ' pts', ...e.weapons, ...e.skills, ...e.equipment].filter(Boolean).join(' · ')
}
function units(lists: List[], test: (e: Entry) => boolean = () => true) {
  const sets = lists.map((l) => entries(l).filter(test))
  const names = sets.map((s) => s.map(nameOf))
  return counts(names).map(([name, n]) => {
    const rows = sets.flat().filter((e) => nameOf(e) === name)
    const pts = rows.map((e) => e.points)
    const low = Math.min(...pts),
      high = Math.max(...pts)
    const partners = counts(names.filter((s) => s.includes(name)).map((s) => s.filter((k) => k !== name))).slice(0, 3)
    return {
      name,
      n,
      rows,
      low,
      high,
      partners,
      variants: counts(sets.map((s) => s.filter((e) => nameOf(e) === name).map(details))),
    }
  })
}
function Units({ items, total }: { items: ReturnType<typeof units>; total: number }) {
  const [more, expand] = useState(false)
  return (
    <>
      {!items.length && <p>No matching profiles.</p>}
      {items.slice(0, more ? undefined : 5).map((u) => (
        <details key={u.name}>
          <summary>
            {u.name} <small>{u.low === u.high ? u.high : u.low + '–' + u.high} pts</small>
            <b>
              {u.n}/{total} · {Math.round((100 * u.n) / total)}%
            </b>
          </summary>
          {u.variants.map(([v, n]) => (
            <p key={v}>
              {n} lists · {v}
            </p>
          ))}
          {u.n >= 3 && u.partners.length > 0 && (
            <p>Frequently taken together · {u.partners.map(([v, n]) => v + ' (' + n + '/' + u.n + ')').join(', ')}</p>
          )}
        </details>
      ))}
      {items.length > 5 && (
        <button onClick={() => expand(!more)}>{more ? 'Show top five' : 'Show all ' + items.length}</button>
      )}
    </>
  )
}
function Scout({ lists }: { lists: List[] }) {
  const brief = useMemo(
    () =>
      threats
        .map(([title, tip, test]) => ({
          title,
          tip,
          items: units(lists, test),
          n: lists.filter((l) => entries(l).some(test)).length,
        }))
        .sort((a, b) => b.n - a.n),
    [lists],
  )
  const common = useMemo(() => units(lists), [lists])
  return (
    <>
      <h2>Prepare for these threats</h2>
      {brief
        .filter((t) => t.n)
        .slice(0, 5)
        .map((t) => (
          <details key={t.title}>
            <summary>
              {t.title}{' '}
              <b>
                {t.n}/{lists.length} lists
              </b>
              <span>
                {t.items
                  .slice(0, 3)
                  .map((r) => r.name)
                  .join(' · ')}
              </span>
            </summary>
            <p>{t.tip}</p>
            <Units items={t.items} total={lists.length} />
          </details>
        ))}
      <details>
        <summary>All eight threat categories</summary>
        {brief.map((t) => (
          <details key={t.title}>
            <summary>
              {t.title} · {t.n} lists
            </summary>
            <p>{t.tip}</p>
            <Units items={t.items} total={lists.length} />
          </details>
        ))}
      </details>
      <p>Flags reflect observed skills and weapons. Check Model Rankings for benchmark scores.</p>
      <h2>Most common units</h2>
      <Units items={common} total={lists.length} />
    </>
  )
}
function Tabs({ names, value, pick }: { names: string[]; value: string; pick: (v: string) => void }) {
  return (
    <div className="switch">
      {names.map((n) => (
        <button key={n} aria-pressed={n === value} onClick={() => pick(n)}>
          {n}
        </button>
      ))}
    </div>
  )
}
function modelRoles(e: Entry) {
  return [
    e.specialist && 'Specialist',
    e.doctor && 'Doctor',
    e.engineer && 'Engineer',
    e.forwardObserver && 'Forward Observer',
    e.hacker && 'Hacker',
    e.chainOfCommand && 'Chain of Command',
    e.lieutenant && 'Lieutenant',
  ].filter((v): v is string => !!v)
}
function Usage({ lists }: { lists: List[] }) {
  const [q, search] = useState(''),
    [sort, order] = useState('List coverage'),
    [filters, set] = useState<Record<string, string>>({})
  const fields: Record<string, (e: Entry) => string[]> = {
    Type: (e) => [e.troopType],
    Skill: (e) => e.skills,
    Weapon: (e) => e.weapons,
    Equipment: (e) => e.equipment,
    Role: modelRoles,
  }
  const all = useMemo(() => lists.flatMap(entries), [lists])
  const filtered = useMemo(
    () =>
      units(
        lists,
        (e) =>
          (e.unit + ' ' + e.profile).toLowerCase().includes(q.trim().toLowerCase()) &&
          Object.entries(filters).every(([k, v]) => !v || fields[k](e).includes(v)),
      ),
    [q, filters, lists],
  )
  const rows = [...filtered]
  if (sort === 'Alphabetical') rows.sort((a, b) => a.name.localeCompare(b.name))
  if (sort === 'Points') rows.sort((a, b) => b.high - a.high)
  if (sort === 'Total selections') rows.sort((a, b) => b.rows.length - a.rows.length)
  return (
    <>
      <input
        aria-label="Troop or profile"
        placeholder="Search units or profiles"
        type="search"
        value={q}
        onChange={(e) => search(e.target.value)}
      />
      <details>
        <summary>Filters · {Object.values(filters).filter(Boolean).length} active</summary>
        <div className="pick">
          {Object.entries(fields).map(([k, read]) => (
            <label key={k}>
              {k}
              <select value={filters[k] || ''} onChange={(e) => set({ ...filters, [k]: e.target.value })}>
                <option value="">All</option>
                {distinct(all.flatMap(read)).map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
          ))}
          <label>
            Sort
            <select value={sort} onChange={(e) => order(e.target.value)}>
              {['List coverage', 'Total selections', 'Points', 'Alphabetical'].map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
          <button
            onClick={() => {
              set({})
              search('')
              order('List coverage')
            }}
          >
            Clear filters
          </button>
        </div>
      </details>
      <Units items={rows} total={lists.length} />
    </>
  )
}
function Fireteams({ lists }: { lists: List[] }) {
  const pairs = useMemo(
    () =>
      counts(
        lists.map((l) => {
          const models = entries(l)
          const legal = eligibleLevel2Teams(
            models.map((e) => ({
              combinedId: e.combinedId,
              unitName: e.unit,
              combatGroup: e.combatGroup,
              fireteamMemberships: e.fireteamEligibility?.memberships,
              fireteamTeams: e.fireteamEligibility?.teams,
            })),
          )
          const combos = new Set<string>()
          for (const a of models)
            for (const b of models) {
              if (a.unit >= b.unit || a.combatGroup !== b.combatGroup) continue
              for (const team of legal.get(a.combinedId) || [])
                if (legal.get(b.combinedId)?.has(team)) combos.add(a.unit + ' + ' + b.unit + ' · ' + team)
            }
          return [...combos]
        }),
      ),
    [lists],
  )
  return (
    <>
      <p>
        Pairs in the same combat group with shared Fireteam eligibility. These are leads to check in Army. Actual team
        declarations and pair legality are unconfirmed.
      </p>
      {!pairs.length && <p>No verified eligibility overlaps in this sample.</p>}
      {pairs.map(([name, n]) => (
        <div className="line" key={name}>
          {name}
          <b>
            {n}/{lists.length}
          </b>
        </div>
      ))}
    </>
  )
}
type Game = {
  winner: string
  winnerFaction: string
  loserFaction: string
  player1Faction: string
  player2Faction: string
  gameType: string
  date: string
  mission: string
  winnerArmyListId: string
  loserArmyListId: string
  winnerRosterFingerprint: string
  loserRosterFingerprint: string
}
function sides(g: Game) {
  const draw = g.winner?.toLowerCase() === 'draw'
  return [draw ? g.player1Faction : g.winnerFaction, draw ? g.player2Faction : g.loserFaction].map((f, i) => ({
    f: normalizeArmyForDisplay(f || ''),
    result: draw ? 0 : i === 0 ? 1 : -1,
    id: i === 0 ? g.winnerArmyListId : g.loserArmyListId,
    hash: i === 0 ? g.winnerRosterFingerprint : g.loserRosterFingerprint,
  }))
}
function records(games: Game[]) {
  const stats = new Map<string, number[]>()
  for (const game of games)
    for (const s of sides(game)) {
      if (!s.f || !game.winner) continue
      for (const k of [s.id && 'id:' + s.id, s.hash && 'hash:' + s.hash].filter(Boolean)) {
        const key = s.f + '|' + k
        const row = stats.get(key) || [0, 0, 0]
        row[1 - s.result]++
        stats.set(key, row)
      }
    }
  return stats
}
function Study({ group, scout }: { group: Group; scout: boolean }) {
  const [tab, pick] = useState('Popular models'),
    [filter, choose] = useState('All lists')
  const games = useSnapshotData<Game[]>('games', !scout)
  const results = useMemo(() => records(games.data || []), [games.data])
  const lists = useMemo(
    () =>
      group.lists.filter((l) => {
        if (filter === 'All lists') return true
        const p = group.faction + '|'
        const r = results.get(p + 'id:' + l.armyListId) || results.get(p + 'hash:' + l.rosterFingerprint)
        if (!r) return filter === 'No linked games'
        return filter === (r[0] > r[2] ? 'Winning' : r[0] < r[2] ? 'Losing' : 'Even')
      }),
    [group, filter, results],
  )
  const players = distinct(lists.map((l) => l.player.trim().toLowerCase())).length
  const avg = (fn: (l: List) => number) => (lists.reduce((a, l) => a + (fn(l) || 0), 0) / lists.length).toFixed(1)
  return (
    <>
      <h2>{group.faction}</h2>
      {!scout && (
        <>
          <Tabs value={tab} names={['Popular models', 'Fireteams', 'Composition', 'Example lists']} pick={pick} />
          {tab !== 'Example lists' && (
            <label>
              Record in linked games
              <select disabled={!games.data} value={filter} onChange={(e) => choose(e.target.value)}>
                {['All lists', 'Winning', 'Even', 'Losing', 'No linked games'].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
          )}
          {games.error && <button onClick={games.retry}>Records unavailable · Retry</button>}
        </>
      )}
      {!scout && tab === 'Example lists' ? (
        <>
          <p>All public submissions for this army</p>
          {group.armyLists.map((a, i) => (
            <div className="line" key={i}>
              {a.player} · {a.submissionDate.slice(0, 10)} · {a.armyName} <CopyList link={a.armyLink} />
            </div>
          ))}
        </>
      ) : !lists.length ? (
        <p>No matching lists.</p>
      ) : (
        <>
          <p>
            {lists.length} lists · {players} {players === 1 ? 'player' : 'players'} ·{' '}
            {avg((l) => l.decoded!.orderCounts.regular)} regular orders ·{' '}
            <strong>{confidence(lists.length, players)} sample</strong>
          </p>
          {players === 1 && <p>All lists come from one player. Treat this as an example of their choices.</p>}
          {scout ? (
            <Scout lists={lists} />
          ) : tab === 'Popular models' ? (
            <Usage key={filter} lists={lists} />
          ) : tab === 'Fireteams' ? (
            <Fireteams lists={lists} />
          ) : (
            <>
              <h2>Average per list</h2>
              {['regular', 'irregular', 'impetuous', 'lieutenant', 'tacticalAwareness'].map((k) => (
                <div className="line" key={k}>
                  {k === 'tacticalAwareness' ? 'Tactical Awareness' : k} orders
                  <b>
                    {avg((l) => {
                      const o = l.decoded!.orderCounts as Record<string, number>
                      return o[k] ?? (k === 'tacticalAwareness' ? o.tactical : 0)
                    })}
                  </b>
                </div>
              ))}
              <h2>Role coverage</h2>
              {counts(lists.map((l) => entries(l).flatMap(modelRoles))).map(([r, n]) => (
                <div key={r} className="line">
                  {r}
                  <b>
                    {n}/{lists.length}
                  </b>
                </div>
              ))}
              <details>
                <summary>Advanced statistics</summary>
                <p>
                  Mean points {avg((l) => l.decoded!.totals.points)} · SWC {avg((l) => l.decoded!.totals.swc)} · Mean
                  wounds or structure per model{' '}
                  {avg((l) => {
                    const values = entries(l)
                      .map((e) => e.wounds || e.structure || 0)
                      .filter(Boolean)
                    return values.reduce((a, b) => a + b, 0) / values.length
                  })}
                </p>
              </details>
            </>
          )}
        </>
      )}
      <details>
        <summary>How to read these numbers</summary>
        <p>
          Coverage counts a unit once per list. Records compare linked wins with losses, with draws neutral. Missing
          links are unclassified. Sample labels depend on lists and distinct player names. Developing starts at 10 lists
          and 3 players, moderate at 25 and 5, strong at 50 and 10. Smaller samples are limited.
        </p>
      </details>
      <p>
        <Link to={buildArmyListsFactionPath(group.faction)}>Browse {group.faction} lists →</Link>
      </p>
    </>
  )
}
function Meta({ groups, factionFilter }: { groups: Group[]; factionFilter: string }) {
  const games = useSnapshotData<Game[]>('games')
  const [mission, setMission] = useState(''),
    [kind, setKind] = useState(''),
    [month, setMonth] = useState('')
  const results = useMemo(() => records(games.data || []), [games.data])
  const rows = useMemo(() => {
    const sample = (games.data || [])
      .filter(
        (g) =>
          g.winner &&
          (!mission || g.mission === mission) &&
          (!kind || g.gameType === kind) &&
          (!month || g.date.startsWith(month)),
      )
      .flatMap(sides)
    return (factionFilter ? [factionFilter] : distinct(sample.map(s => s.f)))
      .map((faction) => {
        const matches = sample.filter((s) => s.f === faction)
        const wins = matches.filter((m) => m.result === 1).length
        const losses = matches.filter((m) => m.result === -1).length
        return { faction, matches, wins, losses }
      })
      .sort((a, b) => b.matches.length - a.matches.length)
  }, [factionFilter, games.data, mission, kind, month])
  if (games.error) return <button onClick={games.retry}>Unable to load games · Retry</button>
  if (!games.data) return <p>Loading game results…</p>
  const menus: [string, string, string[], (s: string) => void][] = [
    ['Mission', mission, games.data.map((g) => g.mission), setMission],
    ['Format', kind, games.data.map((g) => g.gameType), setKind],
    ['Month', month, games.data.map((g) => g.date.slice(0, 7)), setMonth],
  ]
  return (
    <>
      <h2>Portal results</h2>
      <div className="pick">
        {menus.map(([k, v, choices, change]) => (
          <label key={k}>
            {k}
            <select value={v} onChange={(e) => change(e.target.value)}>
              <option value="">All</option>
              {distinct(choices).map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
        ))}
      </div>
      <p>Each appearance counts one player in a game. Win percentage includes draws in the denominator.</p>
      {!rows.some((r) => r.matches.length) && <p>No recorded games for this selection.</p>}
      {rows
        .filter((r) => r.matches.length)
        .map(({ faction, matches, wins, losses }) => (
          <div className="line" key={faction}>
            {groups.some(g => g.faction === faction) ? <Link to={'?view=scout&faction=' + encodeURIComponent(faction)}>{faction}</Link> : <span>{faction} · No list sample</span>}
            <b>
              {matches.length} played · {wins}W {matches.length - wins - losses}D {losses}L ·{' '}
              {Math.round((100 * wins) / matches.length)}%
            </b>
          </div>
        ))}
      <details>
        <summary>Unit inclusion by list record · all dates</summary>
        <p>
          All linked lists in the selected army scope, independent of game filters. Lists with equal wins and losses or
          no linked games are excluded.
        </p>
        {[1, -1].map((sign) => {
          const sample = groups.flatMap((g) =>
            g.lists.filter((l) => {
              const r =
                results.get(g.faction + '|id:' + l.armyListId) ||
                results.get(g.faction + '|hash:' + l.rosterFingerprint)
              return r && Math.sign(r[0] - r[2]) === sign
            }),
          )
          return (
            <section key={sign}>
              <h3>
                {sign === 1 ? 'Winning' : 'Losing'} · {sample.length} lists
              </h3>
              <Units items={units(sample)} total={sample.length} />
            </section>
          )
        })}
      </details>
    </>
  )
}

function CopyList({ link }: { link: string }) {
  const [status, setStatus] = useState('Copy Army code')
  const code = link?.match(/^https:\/\/(?:www\.)?infinitytheuniverse\.com\/army\/list\/([^?#]+)/)?.[1]
  if (!code) return null
  if (status === 'manual')
    return <input readOnly aria-label="Army list code" value={code} onFocus={(e) => e.target.select()} />
  return (
    <button
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(code)
          setStatus('Copied')
        } catch {
          setStatus('manual')
        }
      }}
    >
      {status}
    </button>
  )
}
