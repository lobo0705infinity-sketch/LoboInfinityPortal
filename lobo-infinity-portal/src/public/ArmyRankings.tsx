import { useMemo, useState } from 'react'
import type { Group } from './ArmyReport'
import { buildTacticalAnalysis, type TacticalProfile } from '../services/armyIntelligenceTacticalAnalysis'
function rating(p: TacticalProfile, mode: string) {
  if (mode === 'Mobility')
    return (
      p.mobility && {
        rating: p.mobility.score,
        grade: '',
        globalRank: undefined,
        factionRank: undefined,
        weapon: 'MOV ' + (p.mobility.mov?.join('–') || '—'),
      }
    )
  if (mode === 'ARO') {
    const a = p.aro?.normal,
      b = p.aro?.fireteam
    const state = b && (!a || b.rating > a.rating) ? b : a
    return (
      state && {
        ...state,
        weapon: (state === b ? 'Linked · ' : '') + (state.weaponsUsed.map((w) => w.weapon).join(', ') || 'Dodge'),
      }
    )
  }
  if (mode === 'Gunfighters')
    return (
      p.gunfighter && {
        ...p.gunfighter,
        weapon: (p.gunfighter.state === 'fireteam' ? 'Linked · ' : '') + p.gunfighter.weapon,
      }
    )
  return p.closeCombat
}
export default function Rankings({ groups }: { groups: Group[] }) {
  const [mode, setMode] = useState('Gunfighters'),
    [q, search] = useState(''),
    [limit, show] = useState(5),
    [chosen, pick] = useState<string[]>([])
  const all = useMemo(
    () =>
      groups.flatMap((g) => {
        const profiles: TacticalProfile[] = []
        buildTacticalAnalysis(g.lists, (p) => profiles.push(p))
        return profiles.map((profile, i) => ({
          profile,
          faction: g.faction,
          total: g.lists.length,
          key: g.faction + ':' + i,
        }))
      }),
    [groups],
  )
  const sorted = useMemo(
    () =>
      all
        .flatMap((row) => {
          const score = rating(row.profile, mode)
          return score ? [{ ...row, score }] : []
        })
        .sort((a, b) => b.score.rating - a.score.rating),
    [mode, all],
  )
  const rows = sorted.filter(({ profile: p, faction, score }) =>
    (p.unit + ' ' + p.profile + ' ' + faction + ' ' + score.weapon).toLowerCase().includes(q.trim().toLowerCase()),
  )
  return (
    <>
      <h2>Model Rankings</h2>
      <div className="switch">
        {['Gunfighters', 'Close combat', 'ARO', 'Mobility'].map((v) => (
          <button
            key={v}
            aria-pressed={mode === v}
            onClick={() => {
              setMode(v)
              show(5)
              search('')
            }}
          >
            {v}
          </button>
        ))}
      </div>
      <p>Observed profiles with benchmark data · {rows.length} matches. Select up to three to compare.</p>
      <input
        type="search"
        aria-label="Search profiles"
        placeholder="Search unit, weapon or army"
        value={q}
        onChange={(e) => {
          search(e.target.value)
          show(5)
        }}
      />
      {chosen.length > 0 && (
        <section>
          <h3>
            Comparison <button onClick={() => pick([])}>Clear</button>
          </h3>
          <div className="compare">
            {all
              .filter((r) => chosen.includes(r.key))
              .map(({ profile: p, key, faction }) => (
                <article key={key}>
                  <strong>{p.unit}</strong>
                  <p>
                    {faction} · {p.profile}
                  </p>
                  {['Gunfighters', 'Close combat', 'ARO', 'Mobility'].map((m) => (
                    <div key={m}>
                      {m} <b>{rating(p, m)?.rating.toFixed(1) ?? '—'}</b>
                    </div>
                  ))}
                  <button onClick={() => pick(chosen.filter((k) => k !== key))}>Remove</button>
                </article>
              ))}
          </div>
        </section>
      )}
      {rows.slice(0, limit).map(({ profile, faction, total, key, score: rankedBenchmark }) => (
        <div className="rank" key={key}>
          <details>
            <summary>
              {profile.unit}{' '}
              <b>
                {rankedBenchmark.grade} {rankedBenchmark.rating.toFixed(2)}
              </b>
              <span>{rankedBenchmark.weapon}</span>
              <small>
                {faction} · {profile.profile}
              </small>
            </summary>
            <p>
              Sample · {profile.listCount}/{total} lists · BS {profile.bs ?? '—'} · CC {profile.cc ?? '—'}
            </p>
            {rankedBenchmark.globalRank && (
              <p>
                Global #{rankedBenchmark.globalRank} · Faction #{rankedBenchmark.factionRank ?? '—'}
              </p>
            )}
            {profile.mobility && (
              <p>
                Mobility {profile.mobility.score.toFixed(1)}/100 · Travel {profile.mobility.travel ?? '—'}″
              </p>
            )}
            {profile.aro && (
              <p>
                ARO · Solo {profile.aro.normal?.rating.toFixed(2) ?? '—'} · Linked{' '}
                {profile.aro.fireteam?.rating.toFixed(2) ?? '—'}
              </p>
            )}
            <p>{profile.badges.join(' · ')}</p>
          </details>
          <label>
            <input
              type="checkbox"
              checked={chosen.includes(key)}
              disabled={chosen.length >= 3 && !chosen.includes(key)}
              onChange={(e) => pick(e.target.checked ? [...chosen, key] : chosen.filter((k) => k !== key))}
            />{' '}
            Compare
          </label>
        </div>
      ))}
      {limit < rows.length && <button onClick={() => show(limit + 20)}>Show more</button>}
      <details>
        <summary>How rankings work</summary>
        <p>
          Scores measure benchmark performance, not win probability. Linked scores use eligible team bonuses. Global and
          faction ranks use the benchmark pool, including profiles outside the submitted sample. Mobility is a separate
          movement score.
        </p>
      </details>
    </>
  )
}
