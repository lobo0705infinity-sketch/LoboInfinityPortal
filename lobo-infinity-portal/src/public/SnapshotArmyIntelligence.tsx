import { lazy, Suspense, useState, useMemo, useEffect } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { readArmyIntelligenceFactionParam } from '../services/armyIntelligenceNavigation'
import { useSnapshotData } from './useSnapshotData'
import './SnapshotArmyIntelligence.css'
const Report = lazy(() => import('./ArmyReport'))
const tools = [
  [
    'scout',
    'Scout an Army',
    'Identify threats and prepare your deployment.',
    'M12 2v5m0 10v5M2 12h5m10 0h5M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M12 11v2',
  ],
  [
    'build',
    'Build an Army',
    'Find common loadouts, Fireteams and lists.',
    'm3 7 9-5 9 5-9 5zM3 12l9 5 9-5M3 17l9 5 9-5',
  ],
  ['rank', 'Model Rankings', 'Compare shooters, melee, ARO and mobility.', 'M2 21V11h6v10m0 0V4h8v17m0 0V14h6v7H2'],
  ['meta', 'Meta Statistics', 'See faction use and results by mission.', 'M3 3v18h18M6 16l5-6 4 3 6-9M16 4h5v5'],
]
export default function SnapshotArmyIntelligence() {
  const [params, set] = useSearchParams()
  const selected = readArmyIntelligenceFactionParam(params)
  const view = tools.find((t) => t[0] === params.get('view'))?.[0] || (selected ? 'scout' : '')
  const summary = useSnapshotData<{ options: string[]; available: boolean; decodedLists?: number; legacyLists?: number; failedLists?: number; pendingLists?: number }[]>('army-intelligence-summary')
  const counts = summary.data?.[0]
  const options = summary.data?.[0]?.options || []
  const faction = options.find((n) => n.toLowerCase() === selected.toLowerCase()) || ''
  const [recent, remember] = useState('')
  useEffect(() => {
    try {
      if (faction) localStorage.setItem('lastArmy', faction)
      remember(localStorage.getItem('lastArmy') || '')
    } catch {}
  }, [faction])
  const path = (v: string, name: string) => '?' + new URLSearchParams({ view: v, ...(name ? { faction: name } : {}) })
  const tabs = useMemo(
    () =>
      tools.map(([id, title, desc, d]) => (
        <Link
          key={id}
          aria-current={view === id ? 'page' : undefined}
          to={path(id, faction || (!view && options.includes(recent) ? recent : ''))}
        >
          {!view && (
            <svg
              width="44"
              height="44"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth="1.4"
              fill="none"
              aria-hidden="true"
            >
              <path d={d} />
            </svg>
          )}
          <strong>{title}</strong>
          {!view && <span>{desc}</span>}
        </Link>
      )),
    [view, faction, recent, options],
  )
  const all = view === 'meta' || view === 'rank'
  return (
    <main className="intel">
      <header>
        <h1>Army Intelligence</h1>
        {view && <Link to="/army-intelligence">All tools</Link>}
      </header>
      <nav aria-label="Army tools" className={view ? 'switch' : 'choices'}>
        {tabs}
      </nav>
      {summary.error || (summary.data && !summary.data[0]?.available) ? (
        <p role="alert">
          Army data unavailable. <button onClick={summary.retry}>Retry</button>
        </p>
      ) : !summary.data ? (
        <p role="status">Loading armies…</p>
      ) : (
        <>
          {counts && [counts.decodedLists,counts.pendingLists,counts.failedLists].every(Number.isInteger) &&
            <details>
              <summary>List coverage · {counts.decodedLists} decoded · {counts.pendingLists} pending{counts.legacyLists ? ' · '+counts.legacyLists+' legacy profiles' : ''} · {counts.failedLists} failed</summary>
              <p>Statistics use decoded lists. Pending lists are waiting for processing. Legacy profiles are preserved submissions that the current catalog cannot verify. They are excluded from statistics and automatic retries. Failed lists could not be read.</p>
            </details>}
          <div className="pick">
            <label>
              Choose a faction or sectorial
              <select value={faction} onChange={(e) => set(path(view || 'scout', e.target.value))}>
                <option value="">{all ? 'All armies' : 'Choose an army'}</option>
                {options.map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </label>
            {!view && options.includes(recent) && <Link to={path('scout', recent)}>Last viewed · {recent}</Link>}
          </div>
          {selected && !faction ? (
            <p>That army has no published sample. Choose another army.</p>
          ) : view && (all || faction) ? (
            <Suspense fallback={<p role="status">Loading report…</p>}>
              <Report key={view + faction} view={view} faction={faction} />
            </Suspense>
          ) : null}
        </>
      )}
      <footer>
        <Link to="/army-lists">Browse lists</Link>
        <Link to="/factions">Compare factions</Link>
        <Link to="/little-helper">Ask LLH ↗</Link>
      </footer>
    </main>
  )
}
