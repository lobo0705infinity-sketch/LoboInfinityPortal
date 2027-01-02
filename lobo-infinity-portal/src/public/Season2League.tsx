import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { GOOGLE_FORM_URLS } from '../config/googleForms'
import { LOBO_DISCORD_INVITE_URL } from '../config/communityLinks'
import { isPastEvent } from '../config/eventLifecycle'
import { getEventNavigationConfig } from '../config/eventNavigation'
import type { PublicEvent, PublicGame } from './snapshotTypes'
import {
  season2Parents,
  season2OptionUrl,
  validateSeason2Projection,
} from './season2LeagueTypes'
import type {
  Season2Draw,
  Season2Fixture,
  Season2Option,
  Season2ParentId,
  Season2Round,
  Season2Standing,
} from './season2LeagueTypes'
import './Season2League.css'
import './Season2Design.css'
import images from './season2Images.json'
type Game = Pick<
  PublicGame,
  'player1' | 'player2' | 'id' | 'op' | 'mission' | 'mapSlug' | 'date'
>

const BASE = '/event/event-league-season-2'
type Section =
  'overview' | 'pairings' | 'missions' | 'standings' | 'roster' | 'results'
const SECTION_NAMES: Record<Section, string> = {
  overview: 'Headquarters',
  pairings: 'Pairings',
  missions: 'Missions & Maps',
  standings: 'Standings',
  roster: 'Roster',
  results: 'Results',
}
const sectionFor = (value: string): Section =>
  value === 'overview'
    ? 'overview'
    : value === 'missions' || value === 'rounds' || value === 'schedule'
      ? 'missions'
      : value === 'standings'
        ? 'standings'
        : value === 'players' || value === 'roster'
          ? 'roster'
          : value === 'results'
            ? 'results'
            : 'pairings'
const label = (id: Season2ParentId) =>
  season2Parents.find((p) => p.id === id)?.label ?? id
const date = (value: string) =>
  new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(value + 'T00:00:00Z'))
const days = (round: Season2Round) =>
  date(round.start) + ' – ' + date(round.end)
const eastDate = () =>
  new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: 'America/New_York',
  }).format(new Date())
function currentRound(draw: Season2Draw) {
  const today = eastDate()
  return (
    draw.rounds.find((r) => today >= r.start && today <= r.end)?.number ??
    (today < draw.rounds[0].start ? 1 : 5)
  )
}
type Identity = { signedIn: boolean; verified: boolean; player?: string }
function useSeason2Identity() {
  const [identity, setIdentity] = useState<Identity | null>(null),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/llh', {
      method: 'POST',
      cache: 'no-store',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'season2-my-identity' }),
      signal: controller.signal,
    })
      .then(async (response) => {
        const result = await response.json()
        if (
          !response.ok ||
          typeof result.signedIn !== 'boolean' ||
          typeof result.verified !== 'boolean'
        )
          throw Error('Match sign-in is temporarily unavailable.')
        setIdentity({
          signedIn: result.signedIn,
          verified: result.verified,
          player:
            result.verified && typeof result.player === 'string'
              ? result.player
              : undefined,
        })
      })
      .catch((e) => {
        if (!controller.signal.aborted)
          setError(
            e instanceof Error ? e.message : 'Match sign-in is unavailable.',
          )
      })
    return () => controller.abort()
  }, [])
  async function signIn() {
    setBusy(true)
    setError('')
    try {
      const response = await fetch('/api/aurora-signup?action=login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ returnPath: BASE }),
      })
      const data = await response.json()
      if (
        !response.ok ||
        typeof data.authorizeUrl !== 'string' ||
        !data.authorizeUrl.startsWith('https://discord.com/oauth2/authorize?')
      )
        throw Error('Discord sign-in unavailable.')
      window.location.assign(data.authorizeUrl)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Sign-in unavailable.')
      setBusy(false)
    }
  }
  return { identity, error, busy, signIn }
}

function MapChoice({
  option,
  overhead,
}: {
  option: Season2Option
  overhead: boolean
}) {
  const url = season2OptionUrl(option, 'Map')
  if (!url) return <span>{option.name} · Reference unavailable</span>
  const path = new URL(url).pathname
  const img = images[path.split('/').pop() as keyof typeof images]
  return (
    <Link className="arena-map" to={path}>
      {img && <img alt="" src={overhead ? img.overhead : img.angled} />}
      <strong>{option.name} ↗</strong>
    </Link>
  )
}
function Team({ name }: { name: string }) {
  return (
    <span className="arena-team">
      <span aria-hidden="true">{name.slice(0, 2).toUpperCase()}</span>
      {name}
    </span>
  )
}
export default function Season2League({
  event,
  routeSection,
  games = [],
}: {
  games?: Game[]
  event: PublicEvent & {
    season2Draw: Season2Draw
    season2Standings?: Season2Standing[]
  }
  routeSection: string
}) {
  const draw = event.season2Draw,
    rows = event.season2Standings
  if (!validateSeason2Projection(draw, rows))
    return (
      <main className="portal-shell">
        <section className="panel" role="status">
          <h1>
            Lobo League <em>Season 2</em>
          </h1>
          <p>
            The published league data is temporarily unavailable. Please refresh
            shortly. Match actions are disabled until the complete draw and
            standings are available.
          </p>
          <Link to="/rules?eventId=event-league-season-2">Rules</Link>
        </section>
      </main>
    )
  return (
    <Season2Hub
      games={games}
      event={event}
      draw={draw}
      rows={rows!}
      routeSection={routeSection}
    />
  )
}

function Season2Hub({
  event,
  draw,
  rows,
  routeSection,
  games,
}: {
  games: Game[]
  event: PublicEvent
  draw: Season2Draw
  rows: Season2Standing[]
  routeSection: string
}) {
  const [params, setParams] = useSearchParams()
  const section = sectionFor(routeSection)
  const { identity, error, busy, signIn } = useSeason2Identity()
  const players = useMemo(
    () => new Map(draw.players.map((p) => [p.id, p])),
    [draw],
  )
  const myPlayer =
    identity?.verified && identity.player
      ? draw.players.find((p) => p.name === identity.player)
      : undefined
  const selectedDivision = params.get('division')
  const hasDivision = season2Parents.some((p) => p.id === selectedDivision)
  const division: Season2ParentId = hasDivision
    ? (selectedDivision as Season2ParentId)
    : (myPlayer?.parent ?? 'main')
  const selectedRound = Number(params.get('round'))
  const round =
    draw.rounds.find((r) => r.number === selectedRound) ??
    draw.rounds.find((r) => r.number === currentRound(draw))!
  const standingsView =
    section === 'standings' || section === 'roster' || section === 'results'
  const activeSection = standingsView ? 'standings' : section
  const myMatch =
    myPlayer &&
    draw.fixtures.find(
      (f) =>
        f.roundId === round.id && [f.playerA, f.playerB].includes(myPlayer.id),
    )
  const [matchDetails, setMatchDetails] = useState('')
  const [copied, setCopied] = useState(false)
  const filteredPlayers = draw.players.filter((p) => p.parent === division)
  const fixtures = draw.fixtures.filter(
    (f) => f.parent === division && f.roundId === round.id,
  )
  const member = (id: string | null) =>
    id ? (players.get(id)?.name ?? 'Unknown player') : ''
  const inactive = isPastEvent(event)
  const registrationOpen =
    !inactive &&
    /registration open/i.test([event.status, event.lifecycleStage].join(' '))
  const registrationUrl = getEventNavigationConfig(event.id)?.registrationUrl
  const today = eastDate()
  const reportWindow = today >= round.start && today <= '2027-03-31'
  const canReport = Boolean(
    myMatch &&
    myMatch.kind === 'match' &&
    myMatch.status === 'scheduled' &&
    !inactive &&
    reportWindow,
  )
  function select(key: string, value: string) {
    const next = new URLSearchParams(params)
    next.delete('subdivision')
    next.set(key, value)
    setParams(next)
    setMatchDetails('')
    setCopied(false)
  }
  function viewMyDivision() {
    if (!myPlayer) return
    select('division', myPlayer.parent)
  }
  function path(s: Section) {
    const next = new URLSearchParams()
    if (params.has('division')) next.set('division', division)
    if (params.has('round')) next.set('round', String(round.number))
    return (
      BASE +
      (s === 'overview' ? '' : '/' + (s === 'roster' ? 'players' : s)) +
      (next.size ? '?' + next : '')
    )
  }
  function getMatchText(f: Season2Fixture) {
    return (
      'Lobo League Season 2 · ' +
      label(f.parent) +
      ' · Subdivision ' +
      f.subdivision +
      ' · Round ' +
      round.number +
      ' (' +
      days(round) +
      ') · ' +
      member(f.playerA) +
      ' vs ' +
      member(f.playerB) +
      ' · Fixture ' +
      f.id
    )
  }
  async function copyMatch(f: Season2Fixture) {
    const text = getMatchText(f)
    setMatchDetails(text)
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }
  function resultLink(f: Season2Fixture) {
    return f.status === 'completed' &&
      typeof f.resultId === 'string' &&
      /^\d+$/.test(f.resultId) ? (
      <Link to={'/games/' + f.resultId}>Result →</Link>
    ) : null
  }
  const ranking = rows
    .filter((r) => r.parent === division)
    .sort(
      (a, b) =>
        (a.rank ?? Number.MAX_SAFE_INTEGER) -
          (b.rank ?? Number.MAX_SAFE_INTEGER) || a.name.localeCompare(b.name),
    )
  const completed = draw.fixtures.filter(
    (f) => f.kind === 'match' && f.status === 'completed',
  ).length
  const total = draw.fixtures.filter((f) => f.kind === 'match').length
  const acceptedResults = draw.fixtures.filter(
    (f) =>
      f.parent === division && f.kind === 'match' && f.status === 'completed',
  )

  const home = section === 'overview'
  const [overhead, setOverhead] = useState<string[]>([])
  const gameIndex = new Map(games.map((g) => [String(g.id), g]))
  function gameFor(f: Season2Fixture) {
    const g =
      f.status === 'completed' && f.resultId
        ? gameIndex.get(f.resultId)
        : undefined
    if (
      !g ||
      ![g.player1, g.player2].includes(member(f.playerA)) ||
      ![g.player1, g.player2].includes(member(f.playerB))
    )
      return
    return g
  }
  function match(f: Season2Fixture) {
    const g = gameFor(f)
    const parts = g?.op.match(/^([0-9]+)\s*[–—-]\s*([0-9]+)$/)
    const scores = parts ? parts.slice(1) : null
    if (scores && g?.player2 === member(f.playerA)) scores.reverse()
    return (
      <div className="arena-duel">
        <Team name={member(f.playerA)} />
        <b>
          {scores ? (
            <>
              <span>{scores[0]}</span> – {scores[1]}
            </>
          ) : (
            'vs'
          )}
        </b>
        <Team name={member(f.playerB)} />
      </div>
    )
  }
  const recent = draw.fixtures
    .filter((f) => f.status === 'completed')
    .sort((a, b) => Number(b.resultId) - Number(a.resultId))
    .slice(0, 6)
  const played = fixtures.filter((f) => f.status === 'completed').length
  const count = fixtures.filter((f) => f.kind === 'match').length
  const ownGame = myMatch && gameFor(myMatch)
  const ownMap = round.maps.find(
    (m) => ownGame?.mapSlug && m.url.endsWith('/' + ownGame.mapSlug),
  )
  return (
    <main
      className="portal-shell s2-league s2-live-hub arena"
      data-page={activeSection}
    >
      <header className="s2-hero">
        <div>
          <p className="s2-kicker">January – March 2027</p>
          <h1>
            Lobo League <em>Season 2</em>
          </h1>
          <p className="s2-summary">
            {draw.players.length} players ·{' '}
            <strong>
              {completed} / {total}
            </strong>{' '}
            matches complete
          </p>
        </div>
        <details className="s2-league-info">
          <summary>
            League info <span aria-hidden="true">⌄</span>
          </summary>
          <div className="s2-info-content">
            <p>
              {draw.players.length === 42 ? (
                <>
                  Main Men and Proving Grounds A and B play four matches with
                  one bye. Proving Grounds C plays five matches with no byes.
                </>
              ) : (
                <>All four divisions play four matches with one bye.</>
              )}
            </p>
            <p>
              {draw.players.length} placed ·{' '}
              {event.registeredCount ?? draw.players.length} registered
              <br />
              Rounds Jan 1 – Mar 11 · Makeups Mar 12 – 31
            </p>
            <Link to="/rules?eventId=event-league-season-2">
              League rules →
            </Link>
            {registrationOpen && registrationUrl && (
              <>
                <a
                  href={registrationUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Registration ↗
                </a>
                <p className="s2-note">
                  The published draw is frozen. New registrants are not
                  automatically added to fixtures and require Commissioner
                  review.
                </p>
              </>
            )}
          </div>
        </details>
      </header>
      <nav className="s2-view-nav" aria-label="Season 2 sections">
        {(['overview', 'pairings', 'missions', 'standings'] as const).map(
          (s) => (
            <Link
              key={s}
              to={path(s)}
              aria-current={activeSection === s ? 'page' : undefined}
            >
              {' '}
              {s === 'overview' ? (
                <>
                  <span className="wide">Headquarters</span>
                  <span className="narrow">Home</span>
                </>
              ) : (
                SECTION_NAMES[s]
              )}
            </Link>
          ),
        )}
      </nav>
      <div className="s2-section-nav">
        <div className="s2-controls">
          {section !== 'missions' && (
            <label>
              Division
              <select
                aria-label="Division"
                value={division}
                onChange={(e) => select('division', e.target.value)}
              >
                {season2Parents.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          {(home || section === 'pairings' || section === 'missions') && (
            <label>
              Round
              <select
                aria-label="Round"
                value={round.number}
                onChange={(e) => select('round', e.target.value)}
              >
                {draw.rounds.map((r) => (
                  <option key={r.id} value={r.number}>
                    Round {r.number} · {days(r)}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        {(home || section === 'pairings') && (!identity?.verified || error) && (
          <section className="s2-account-strip" aria-label="My Match">
            <span>
              <strong>My match</strong>{' '}
              {error ? (
                <span role="status">
                  {error} Public pairings remain available.
                </span>
              ) : !identity ? (
                <span role="status">Checking account…</span>
              ) : identity.signedIn ? (
                <span>
                  Discord is connected, but this account is not yet verified for
                  your Portal player. If you already have a player profile, ask
                  the Commissioner to confirm your existing link; do not
                  register a duplicate.
                </span>
              ) : (
                <span>Sign in to see your match.</span>
              )}
            </span>
            {!error && identity && !identity.verified && (
              <div className="s2-inline-actions">
                {identity.signedIn ? (
                  <>
                    <Link to="/join">Check profile →</Link>
                    <button
                      className="s2-text-button"
                      type="button"
                      disabled={busy}
                      onClick={() => void signIn()}
                    >
                      Switch account
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="s2-primary"
                    disabled={busy}
                    onClick={() => void signIn()}
                  >
                    Sign in with Discord
                  </button>
                )}
              </div>
            )}
          </section>
        )}
      </div>

      {home && (
        <div className="s2-heading">
          <div>
            <p className="s2-kicker">
              Round {round.number} · {days(round)}
            </p>
            <h2>League Headquarters</h2>
          </div>
        </div>
      )}
      {(home || section === 'pairings') && (
        <div className={home ? 'arena-grid' : ''}>
          {identity?.verified && !error && (home || myMatch?.status !== 'completed' || division !== myMatch.parent) && (
            <section className="s2-my-match" aria-label="My Match">
              <span className="s2-kicker">My Match</span>
              {!myPlayer ? (
                <p>
                  Your verified Portal player is not in the published Season 2
                  draw.
                </p>
              ) : myMatch ? (
                <>
                  {myMatch.kind === 'bye' ? (
                    <h2>{myPlayer.name} — Bye</h2>
                  ) : (
                    match(myMatch)
                  )}
                  {ownGame && (
                    <p>
                      {ownGame.mission} · {ownMap?.name ?? days(round)}
                    </p>
                  )}
                  <p>
                    {label(myMatch.parent)} · Round {round.number} ·{' '}
                    {days(round)}
                  </p>
                  {myMatch.kind === 'bye' ? (
                    <p>No match to arrange or report this round.</p>
                  ) : myMatch.status === 'completed' ? (
                    <div className="arena-final">
                      ✓ Completed {resultLink(myMatch)}
                    </div>
                  ) : (
                    <>
                      <div className="s2-actions">
                        {canReport && (
                          <a
                            className="s2-action s2-primary"
                            href={GOOGLE_FORM_URLS.league}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            Report League game ↗
                          </a>
                        )}
                        {!inactive && (
                          <a
                            className={
                              canReport
                                ? 's2-inline-link'
                                : 's2-action s2-primary'
                            }
                            href={LOBO_DISCORD_INVITE_URL}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            Arrange on Discord ↗
                          </a>
                        )}
                        <button
                          className="s2-text-button"
                          type="button"
                          onClick={() => void copyMatch(myMatch)}
                        >
                          Copy fixture details
                        </button>
                        {division !== myPlayer.parent && (
                          <button
                            className="s2-text-button"
                            type="button"
                            onClick={viewMyDivision}
                          >
                            View my division
                          </button>
                        )}
                      </div>
                      {!canReport && !inactive && (
                        <p>
                          Reporting opens when this round starts and remains
                          available through March 31.
                        </p>
                      )}
                      {canReport && (
                        <p>
                          Use the official League form for this fixture. The
                          result may be held for Commissioner review. Only an
                          accepted result counts in standings. Report the actual
                          play date and approved mission/map choice. The LLH
                          game code remains optional.
                        </p>
                      )}
                      {matchDetails && (
                        <p role="status">
                          {copied
                            ? 'Fixture details copied.'
                            : 'Copy these fixture details manually:'}{' '}
                          <span>{matchDetails}</span>
                        </p>
                      )}
                    </>
                  )}
                </>
              ) : (
                <p>
                  Your match could not be located in the current published draw.
                </p>
              )}
            </section>
          )}
          {home && (
            <>
              {(!identity?.verified || error) && (
                <section className="s2-panel">
                  <h3>Round {round.number}</h3>
                  <p>
                    {count} matches · {fixtures.length - count} byes
                  </p>
                  <Link to={path('pairings')}>View pairings →</Link>
                </section>
              )}
              <section className="s2-panel">
                <div className="arena-bar">
                  <h3>{label(division)}</h3>
                  <Link to={path('standings')}>Standings →</Link>
                </div>
                <div className="arena-stat">
                  <b>Rank</b>
                  <b>Player</b>
                  <b>TP</b>
                  <b>OP</b>
                  <b>VP</b>
                </div>
                {ranking
                  .filter((r) => r.games)
                  .slice(0, 3)
                  .map((r) => (
                    <div key={r.id} className="arena-stat">
                      <b>{r.rank}</b>
                      <strong>{r.name}</strong>
                      <b>{r.tp}</b>
                      <span>{r.op}</span>
                      <span>{r.vp}</span>
                    </div>
                  ))}
                <p>
                  Round {round.number} · {played} of {count} matches played
                </p>
                <progress
                  value={played}
                  max={count || 1}
                  aria-label="Division round progress"
                />
              </section>
            </>
          )}
        </div>
      )}
      {home && (
        <>
          <div className="s2-heading">
            <div>
              <p className="s2-kicker">All divisions</p>
              <h2>Latest results</h2>
            </div>
          </div>
          <div className="arena-grid">
            {recent.map((f) => (
              <section key={f.id} className="s2-panel">
                {match(f)}
                <div className="arena-bar">
                  <small>
                    {label(f.parent)} · {gameFor(f)?.mission ?? 'Completed'}
                  </small>
                  {resultLink(f)}
                </div>
              </section>
            ))}
            {!recent.length && <p>No accepted games yet.</p>}
          </div>
        </>
      )}
      {section === 'pairings' && (
        <>
          <div className="s2-heading">
            <div>
              <p className="s2-kicker">
                {label(division)} · {days(round)} · {count} matches ·{' '}
                {fixtures.length - count} byes
              </p>
              <h2>Round {round.number} pairings</h2>
            </div>
          </div>
          <section className="arena-round" aria-label="Division pairings">
            {fixtures
              .filter((f) => f.kind === 'match')
              .sort(
                (a, b) =>
                  Number(b.status === 'completed') -
                  Number(a.status === 'completed'),
              )
              .map((f) => (
                <div
                  key={f.id}
                  className={
                    'arena-fixture ' + (myMatch === f ? 'arena-me' : '')
                  }
                >
                  <small>Group {f.subdivision}</small>
                  {match(f)}
                  <small>
                    {f.status === 'completed' ? (
                      <>Completed {resultLink(f)}</>
                    ) : (
                      'Scheduled'
                    )}
                  </small>
                </div>
              ))}
          </section>
          {count < fixtures.length && (
            <div className="arena-bar s2-panel">
              <span className="s2-kicker">Byes</span>
              <strong>
                {fixtures
                  .filter((f) => f.kind === 'bye')
                  .map((f) => member(f.playerA))
                  .join(' · ')}
              </strong>
            </div>
          )}
          <p className="s2-note">
            Makeup window: March 12 – 31. Rescheduled matches remain attached to
            their original round.
          </p>
        </>
      )}
      {section === 'missions' && (
        <>
          <div className="s2-heading">
            <div>
              <p className="s2-kicker">
                Shared by all four divisions · {days(round)}
              </p>
              <h2>Round {round.number} missions &amp; maps</h2>
              <p>
                Roll a die each. The higher roll chooses the mission. The lower
                roll chooses one of its two compatible maps.
              </p>
            </div>
          </div>
          <section className="arena-grid" aria-label="Round missions and maps">
            {round.missions.map((m, i) => {
              const url = season2OptionUrl(m, 'Mission'),
                show = overhead.includes(m.id)
              return (
                <article className="arena-option" key={m.id}>
                  <div className="arena-bar">
                    <h3>
                      <em>0{i + 1}</em> {m.name}
                    </h3>
                    {url && (
                      <a href={url} target="_blank" rel="noopener noreferrer">
                        Mission rules ↗
                      </a>
                    )}
                  </div>
                  <div className="arena-pics">
                    {round.maps
                      .filter((x) => x.assignedMissionId === m.id)
                      .map((x) => (
                        <MapChoice key={x.id} option={x} overhead={show} />
                      ))}
                  </div>
                  <button
                    type="button"
                    aria-pressed={show}
                    onClick={() =>
                      setOverhead((old) =>
                        show ? old.filter((id) => id !== m.id) : [...old, m.id],
                      )
                    }
                  >
                    {show ? 'Show angled views' : 'Compare overheads'} ⇄
                  </button>
                </article>
              )
            })}
          </section>
        </>
      )}
      {standingsView && (
        <>
          <div className="s2-heading">
            <div>
              <p className="s2-kicker">{label(division)}</p>
              <h2>Standings</h2>
              <p>
                Accepted completed matches only. Byes do not count as games or
                points.
              </p>
            </div>
          </div>
          <section className="s2-panel s2-table-panel">
            <div
              tabIndex={0}
              className="s2-table-scroll"
              aria-label="Scrollable standings table"
            >
              <table>
                <caption className="s2-visually-hidden">
                  {label(division)} standings
                </caption>
                <thead>
                  <tr>
                    {[
                      'Rank',
                      'Player',
                      'Group',
                      'Games',
                      'W',
                      'D',
                      'L',
                      'TP',
                      'OP',
                      'VP',
                    ].map((h) => (
                      <th scope="col" key={h}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {ranking.map((r) => (
                    <tr
                      key={r.id}
                      className={r.id === myPlayer?.id ? 'arena-me' : undefined}
                    >
                      <td>{r.games === 0 ? '—' : (r.rank ?? '—')}</td>
                      <th scope="row">
                        {r.name}
                        <small className="narrow">
                          Group {r.subdivision} · {r.games} played · {r.wins}W{' '}
                          {r.draws}D {r.losses}L
                        </small>
                      </th>
                      <td>{r.subdivision}</td>
                      {[
                        r.games,
                        r.wins,
                        r.draws,
                        r.losses,
                        r.tp,
                        r.op,
                        r.vp,
                      ].map((n, i) => (
                        <td key={i}>{n}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          <details
            key={'roster-' + section}
            className="s2-standing-details"
            open={section === 'roster'}
          >
            <summary>
              Roster <span> · {filteredPlayers.length} players</span>
            </summary>
            <div className="s2-disclosure-body">
              <ul className="s2-roster">
                {filteredPlayers
                  .slice()
                  .sort((a, b) => a.name.localeCompare(b.name))
                  .map((p) => (
                    <li key={p.id}>
                      {p.name}{' '}
                      <span
                        className="s2-roster-group"
                        aria-label={'Group ' + p.subdivision}
                      >
                        {p.subdivision}
                      </span>
                    </li>
                  ))}
              </ul>
            </div>
          </details>
          <details
            key={'results-' + section}
            className="s2-standing-details"
            open={section === 'results'}
          >
            <summary>
              Accepted results{' '}
              <span>
                {' '}
                · {acceptedResults.length}{' '}
                {acceptedResults.length === 1 ? 'match' : 'matches'}
              </span>
            </summary>
            <div className="s2-disclosure-body">
              <ul className="s2-match-list">
                {acceptedResults.map((f) => (
                  <li key={f.id}>
                    {match(f)}
                    {resultLink(f) ?? <span>Completed</span>}
                  </li>
                ))}
              </ul>
              {acceptedResults.length === 0 && (
                <p>No accepted results for this selection yet.</p>
              )}
            </div>
          </details>
        </>
      )}
    </main>
  )
}
